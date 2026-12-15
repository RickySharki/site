package main

import (
	"bufio"
	"encoding/json"
	"fmt"
	"io"
	"os"
)

const mcpProtocolVersion = "2025-06-18"

type rpcRequest struct {
	JSONRPC string          `json:"jsonrpc"`
	ID      json.RawMessage `json:"id,omitempty"`
	Method  string          `json:"method"`
	Params  json.RawMessage `json:"params,omitempty"`
}

type rpcError struct {
	Code    int    `json:"code"`
	Message string `json:"message"`
}

type rpcResponse struct {
	JSONRPC string          `json:"jsonrpc"`
	ID      json.RawMessage `json:"id"`
	Result  any             `json:"result,omitempty"`
	Error   *rpcError       `json:"error,omitempty"`
}

func mcpToolSpec() map[string]any {
	return map[string]any{
		"name":        "search_ricky",
		"description": "Find a keyword in Ricky's public portfolio. Returns excerpts, source URL and content SHA-256.",
		"inputSchema": map[string]any{
			"type": "object",
			"properties": map[string]any{
				"query": map[string]any{
					"type":      "string",
					"minLength": 1,
					"maxLength": maxQueryRunes,
				},
			},
			"required":             []string{"query"},
			"additionalProperties": false,
		},
		"annotations": map[string]any{
			"readOnlyHint": true,
		},
	}
}

func isValidRPCID(raw json.RawMessage) bool {
	if len(raw) == 0 {
		return true
	}
	var v any
	if err := json.Unmarshal(raw, &v); err != nil {
		return false
	}
	switch v.(type) {
	case nil, string, float64:
		return true
	default:
		return false
	}
}

func runMCP(paths daemonPaths, in io.Reader, out io.Writer) error {
	scanner := bufio.NewScanner(in)
	scanner.Buffer(make([]byte, 0, 64*1024), 1024*1024)
	enc := json.NewEncoder(out)
	ready := false

	send := func(id json.RawMessage, result any, rpcErr *rpcError) {
		if len(id) == 0 || !isValidRPCID(id) {
			id = json.RawMessage("null")
		}
		_ = enc.Encode(rpcResponse{
			JSONRPC: "2.0",
			ID:      id,
			Result:  result,
			Error:   rpcErr,
		})
	}

	for scanner.Scan() {
		line := scanner.Bytes()
		if len(line) == 0 {
			continue
		}

		var rawObj map[string]json.RawMessage
		if !json.Valid(line) {
			send(nil, nil, &rpcError{Code: -32700, Message: "Parse error"})
			continue
		}
		if err := json.Unmarshal(line, &rawObj); err != nil || rawObj == nil {
			send(nil, nil, &rpcError{Code: -32600, Message: "Invalid request"})
			continue
		}

		var req rpcRequest
		if err := json.Unmarshal(line, &req); err != nil {
			send(nil, nil, &rpcError{Code: -32600, Message: "Invalid request"})
			continue
		}
		if req.JSONRPC != "2.0" || req.Method == "" || !isValidRPCID(req.ID) {
			send(req.ID, nil, &rpcError{Code: -32600, Message: "Invalid request"})
			continue
		}
		// Notifications have no id and expect no response.
		if len(req.ID) == 0 {
			continue
		}

		switch req.Method {
		case "initialize":
			ready = true
			send(req.ID, map[string]any{
				"protocolVersion": mcpProtocolVersion,
				"capabilities":    map[string]any{"tools": map[string]any{}},
				"serverInfo":      map[string]any{"name": "wuse-cli", "version": version},
			}, nil)
		case "ping":
			send(req.ID, map[string]any{}, nil)
		case "tools/list":
			if !ready {
				send(req.ID, nil, &rpcError{Code: -32600, Message: "Initialize first"})
				continue
			}
			send(req.ID, map[string]any{"tools": []any{mcpToolSpec()}}, nil)
		case "tools/call":
			if !ready {
				send(req.ID, nil, &rpcError{Code: -32600, Message: "Initialize first"})
				continue
			}
			var params struct {
				Name      string         `json:"name"`
				Arguments map[string]any `json:"arguments"`
			}
			if err := json.Unmarshal(req.Params, &params); err != nil || params.Name != "search_ricky" || len(params.Arguments) != 1 {
				send(req.ID, nil, &rpcError{Code: -32602, Message: "Expected search_ricky with a query of 1–120 characters"})
				continue
			}
			rawQuery, ok := params.Arguments["query"].(string)
			if !ok {
				send(req.ID, nil, &rpcError{Code: -32602, Message: "Expected search_ricky with a query of 1–120 characters"})
				continue
			}
			if _, err := validateQuery(rawQuery); err != nil {
				send(req.ID, nil, &rpcError{Code: -32602, Message: "Expected search_ricky with a query of 1–120 characters"})
				continue
			}

			resp, err := callDaemon(paths, "search", rawQuery)
			if err != nil {
				send(req.ID, map[string]any{
					"isError": true,
					"content": []map[string]string{{"type": "text", "text": err.Error()}},
				}, nil)
				continue
			}
			encoded, _ := json.Marshal(resp.Search)
			send(req.ID, map[string]any{
				"content": []map[string]string{{"type": "text", "text": string(encoded)}},
			}, nil)
		default:
			if !ready {
				send(req.ID, nil, &rpcError{Code: -32600, Message: "Initialize first"})
				continue
			}
			send(req.ID, nil, &rpcError{Code: -32601, Message: "Unknown method"})
		}
	}

	if err := scanner.Err(); err != nil {
		return fmt.Errorf("read stdin: %w", err)
	}
	return nil
}

func printMCPConfig() error {
	exe, err := os.Executable()
	if err != nil {
		return fmt.Errorf("resolve executable: %w", err)
	}
	cfg := map[string]any{
		"mcpServers": map[string]any{
			"wuse": map[string]any{
				"command": exe,
				"args":    []string{"mcp"},
			},
		},
	}
	enc := json.NewEncoder(os.Stdout)
	enc.SetIndent("", "  ")
	return enc.Encode(cfg)
}
