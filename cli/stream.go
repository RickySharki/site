package main

import (
	"bufio"
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"os"
	"strings"
	"sync"
	"time"
)

const (
	streamInitialBufBytes = 256 * 1024
	streamMaxLineBytes    = 8 * 1024 * 1024
	streamFlushInterval   = 80 * time.Millisecond
	streamMaxBatchItems   = 32
	maxEncodedBatchBytes  = 96 * 1024 // safely below relay's 128 KiB limit
	maxPendingStreamBytes = 256 * 1024
	maxCloseDrainTime     = 5 * time.Second
)

type streamItem struct {
	Type    string `json:"type"` // thinking | delta | tool | stderr
	Content string `json:"content"`
	Tool    string `json:"tool,omitempty"`
}

func estimateItemBytes(it streamItem) int {
	return len(it.Content) + len(it.Tool) + len(it.Type) + 32
}

// readStreamLine reads one newline-delimited record up to streamMaxLineBytes.
// Oversized lines are discarded cleanly without stalling subsequent records.
func readStreamLine(r *bufio.Reader) ([]byte, error) {
	var line []byte
	discard := false
	for {
		chunk, err := r.ReadSlice('\n')
		if errors.Is(err, bufio.ErrBufferFull) {
			if !discard {
				line = append(line, chunk...)
				if len(line) > streamMaxLineBytes {
					discard = true
					line = nil
				}
			}
			continue
		}
		if err != nil {
			if !errors.Is(err, io.EOF) {
				return nil, err
			}
			if discard {
				return nil, bufio.ErrTooLong
			}
			if tail := append(line, chunk...); len(tail) > 0 {
				if len(tail) > streamMaxLineBytes {
					return nil, bufio.ErrTooLong
				}
				return tail, nil
			}
			return nil, io.EOF
		}
		if discard {
			return nil, bufio.ErrTooLong
		}
		line = append(line, chunk[:len(chunk)-1]...)
		if len(line) > streamMaxLineBytes {
			return nil, bufio.ErrTooLong
		}
		if n := len(line); n > 0 && line[n-1] == '\r' {
			line = line[:n-1]
		}
		return line, nil
	}
}

// streamParser tracks incremental partial deltas per turn so full assistant
// snapshots do not duplicate text/thinking already emitted live.
type streamParser struct {
	runtimeName        string
	sawPartialDelta    bool
	sawPartialThinking bool
}

func newStreamParser(runtimeName string) *streamParser {
	return &streamParser{runtimeName: runtimeName}
}

func (p *streamParser) ParseLine(rawLine string) []streamItem {
	trimmed := strings.TrimSpace(rawLine)
	if trimmed == "" {
		return nil
	}
	if !strings.HasPrefix(trimmed, "{") {
		return []streamItem{{Type: "delta", Content: rawLine + "\n"}}
	}

	var env map[string]any
	if err := json.Unmarshal([]byte(trimmed), &env); err != nil {
		return []streamItem{{Type: "delta", Content: rawLine + "\n"}}
	}

	typ, _ := env["type"].(string)
	switch p.runtimeName {
	case "claude":
		return p.parseClaudeJSON(typ, env)
	case "codex":
		return parseCodexJSON(typ, env)
	default:
		if text, ok := env["text"].(string); ok && text != "" {
			return []streamItem{{Type: "delta", Content: text}}
		}
		return []streamItem{{Type: "delta", Content: rawLine + "\n"}}
	}
}

func (p *streamParser) parseClaudeDelta(env map[string]any) []streamItem {
	delta, _ := env["delta"].(map[string]any)
	dt, _ := delta["type"].(string)
	switch dt {
	case "text_delta":
		if s, _ := delta["text"].(string); s != "" {
			p.sawPartialDelta = true
			return []streamItem{{Type: "delta", Content: s}}
		}
	case "thinking_delta":
		if s, _ := delta["thinking"].(string); s != "" {
			p.sawPartialThinking = true
			return []streamItem{{Type: "thinking", Content: s}}
		}
	}
	return nil
}

func (p *streamParser) parseClaudeJSON(typ string, env map[string]any) []streamItem {
	switch typ {
	case "stream_event":
		inner, _ := env["event"].(map[string]any)
		innerType, _ := inner["type"].(string)
		if innerType == "content_block_delta" {
			return p.parseClaudeDelta(inner)
		}
		return nil
	case "content_block_delta":
		return p.parseClaudeDelta(env)
	case "assistant":
		msg, _ := env["message"].(map[string]any)
		blocks, _ := msg["content"].([]any)
		var out []streamItem
		for _, b := range blocks {
			m, _ := b.(map[string]any)
			bt, _ := m["type"].(string)
			switch bt {
			case "thinking":
				if !p.sawPartialThinking {
					if s, _ := m["thinking"].(string); s != "" {
						out = append(out, streamItem{Type: "thinking", Content: s + "\n"})
					}
				}
			case "text":
				if !p.sawPartialDelta {
					if s, _ := m["text"].(string); s != "" {
						out = append(out, streamItem{Type: "delta", Content: s + "\n"})
					}
				}
			case "tool_use":
				name, _ := m["name"].(string)
				rawIn, _ := json.Marshal(m["input"])
				summary := string(rawIn)
				if len(summary) > 300 {
					summary = summary[:300] + "..."
				}
				out = append(out, streamItem{Type: "tool", Tool: name, Content: summary})
			}
		}
		// Reset per-message partial flags after the snapshot completes.
		p.sawPartialDelta = false
		p.sawPartialThinking = false
		return out
	case "result", "system", "user":
		return nil
	default:
		return nil
	}
}

func parseCodexJSON(typ string, env map[string]any) []streamItem {
	switch typ {
	case "item.completed", "item.updated", "item.started":
		item, _ := env["item"].(map[string]any)
		it, _ := item["type"].(string)
		switch it {
		case "reasoning":
			if s, _ := item["text"].(string); s != "" {
				return []streamItem{{Type: "thinking", Content: s + "\n"}}
			}
		case "agent_message":
			if s, _ := item["text"].(string); s != "" {
				return []streamItem{{Type: "delta", Content: s + "\n"}}
			}
		case "command_execution":
			cmdStr, _ := item["command"].(string)
			if cmdStr != "" {
				return []streamItem{{Type: "tool", Tool: "shell", Content: cmdStr}}
			}
		}
		return nil
	default:
		return nil
	}
}

// streamBatcher coalesces consecutive delta/thinking/stderr chunks, flushes the
// very first visible frame immediately (0ms leading-edge), bounds pending memory
// and encoded HTTP body sizes, and drains within a bounded total deadline on Close.
type streamBatcher struct {
	mu             sync.Mutex
	pendingType    string
	pendingContent strings.Builder
	batch          []streamItem
	pendingBytes   int
	droppedItems   int

	sendFn    func(ctx context.Context, items []streamItem) error
	firstOnce sync.Once
	trigger   chan struct{}
	done      chan struct{}
	wg        sync.WaitGroup
}

func newStreamBatcher(sendFn func(ctx context.Context, items []streamItem) error) *streamBatcher {
	b := &streamBatcher{
		sendFn:  sendFn,
		trigger: make(chan struct{}, 1),
		done:    make(chan struct{}),
	}
	b.wg.Add(1)
	go b.loop()
	return b
}

func (b *streamBatcher) sealLocked() {
	if b.pendingContent.Len() == 0 {
		return
	}
	it := streamItem{
		Type:    b.pendingType,
		Content: b.pendingContent.String(),
	}
	b.batch = append(b.batch, it)
	b.pendingBytes += estimateItemBytes(it)
	b.pendingContent.Reset()
	b.pendingType = ""
}

func (b *streamBatcher) enforceCapLocked() {
	for len(b.batch) > 0 && b.pendingBytes+b.pendingContent.Len() > maxPendingStreamBytes {
		b.pendingBytes -= estimateItemBytes(b.batch[0])
		b.batch = b.batch[1:]
		b.droppedItems++
	}
}

func (b *streamBatcher) Add(item streamItem) {
	if item.Content == "" && item.Tool == "" {
		return
	}
	// Cap individual item content well below the relay's 32 KiB item cap.
	if len(item.Content) > 24*1024 {
		item.Content = item.Content[:24*1024]
	}

	coalesceable := item.Type == "delta" || item.Type == "thinking" || item.Type == "stderr"

	b.mu.Lock()
	if coalesceable {
		if b.pendingType != "" && b.pendingType != item.Type {
			b.sealLocked()
		}
		if b.pendingType == "" {
			b.pendingType = item.Type
		}
		b.pendingContent.WriteString(item.Content)
		if b.pendingContent.Len() >= 8192 {
			b.sealLocked()
		}
	} else {
		b.sealLocked()
		b.batch = append(b.batch, item)
		b.pendingBytes += estimateItemBytes(item)
	}
	b.enforceCapLocked()
	shouldFlushNow := len(b.batch) >= streamMaxBatchItems || b.pendingBytes >= maxEncodedBatchBytes/2
	b.mu.Unlock()

	b.firstOnce.Do(func() {
		select {
		case b.trigger <- struct{}{}:
		default:
		}
	})
	if shouldFlushNow {
		select {
		case b.trigger <- struct{}{}:
		default:
		}
	}
}

func (b *streamBatcher) drain() ([]streamItem, int) {
	b.mu.Lock()
	defer b.mu.Unlock()
	b.sealLocked()
	dropped := b.droppedItems
	b.droppedItems = 0
	if len(b.batch) == 0 {
		return nil, dropped
	}
	out := b.batch
	b.batch = nil
	b.pendingBytes = 0
	return out, dropped
}

func splitEncodedChunks(items []streamItem) [][]streamItem {
	var chunks [][]streamItem
	var cur []streamItem
	curEncoded := 256 // envelope overhead (taskId, claimToken, JSON framing)

	for _, it := range items {
		encoded, err := json.Marshal(it)
		if err != nil {
			continue
		}
		itemLen := len(encoded) + 2
		if len(cur) > 0 && (len(cur) >= streamMaxBatchItems || curEncoded+itemLen > maxEncodedBatchBytes) {
			chunks = append(chunks, cur)
			cur = nil
			curEncoded = 256
		}
		cur = append(cur, it)
		curEncoded += itemLen
	}
	if len(cur) > 0 {
		chunks = append(chunks, cur)
	}
	return chunks
}

func (b *streamBatcher) flushWithContext(ctx context.Context) {
	items, dropped := b.drain()
	if dropped > 0 {
		fmt.Fprintf(os.Stderr, "wuse connect: stream queue saturated; dropped %d buffered chunk(s)\n", dropped)
	}
	if len(items) == 0 {
		return
	}
	for _, chunk := range splitEncodedChunks(items) {
		if ctx.Err() != nil {
			fmt.Fprintf(os.Stderr, "wuse connect: stream flush deadline reached; remaining chunks skipped\n")
			return
		}
		if err := b.sendFn(ctx, chunk); err != nil {
			fmt.Fprintf(os.Stderr, "wuse connect: stream delivery error: %v\n", err)
		}
	}
}

func (b *streamBatcher) loop() {
	defer b.wg.Done()
	ticker := time.NewTicker(streamFlushInterval)
	defer ticker.Stop()
	for {
		select {
		case <-b.trigger:
			ctx, cancel := context.WithTimeout(context.Background(), 4*time.Second)
			b.flushWithContext(ctx)
			cancel()
		case <-ticker.C:
			ctx, cancel := context.WithTimeout(context.Background(), 4*time.Second)
			b.flushWithContext(ctx)
			cancel()
		case <-b.done:
			// Single bounded total deadline for final drain before /complete.
			ctx, cancel := context.WithTimeout(context.Background(), maxCloseDrainTime)
			b.flushWithContext(ctx)
			cancel()
			return
		}
	}
}

func (b *streamBatcher) Close() {
	close(b.done)
	b.wg.Wait()
}

func postStreamEvents(ctx context.Context, client *http.Client, endpoint, connectToken, taskID, claimToken string, items []streamItem) error {
	payload, err := json.Marshal(map[string]any{
		"taskId":     taskID,
		"claimToken": claimToken,
		"events":     items,
	})
	if err != nil {
		return err
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, endpoint, bytes.NewReader(payload))
	if err != nil {
		return err
	}
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("Authorization", "Bearer "+connectToken)
	req.Header.Set("User-Agent", "wuse-cli/"+version)

	resp, err := client.Do(req)
	if err != nil {
		return err
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		body, _ := io.ReadAll(io.LimitReader(resp.Body, 512))
		return fmt.Errorf("HTTP %d: %s", resp.StatusCode, strings.TrimSpace(string(body)))
	}
	_, _ = io.Copy(io.Discard, io.LimitReader(resp.Body, 4096))
	return nil
}
