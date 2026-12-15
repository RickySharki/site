package main

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"fmt"
	"io"
	"net/http"
	"sort"
	"strings"
	"sync"
	"time"
)

const (
	defaultSourceURL = "https://wuse.dev/llms-full.txt"
	cacheTTL         = 5 * time.Minute
	fetchTimeout     = 8 * time.Second
	maxProfileBytes  = 256 * 1024
	maxQueryRunes    = 120
	maxMatches       = 6
)

// profileSourceURL is overridden only in unit/integration tests.
var profileSourceURL = defaultSourceURL

type Section struct {
	Title string `json:"title"`
	Body  string `json:"body"`
}

type SearchResult struct {
	Source    string    `json:"source"`
	SHA256    string    `json:"sha256"`
	FetchedAt string    `json:"fetchedAt"`
	Cached    bool      `json:"cached"`
	Matches   []Section `json:"matches"`
}

type profileSnapshot struct {
	sections  []Section
	fetchedAt time.Time
	sha256    string
}

type inflightFetch struct {
	done chan struct{}
	snap *profileSnapshot
	err  error
}

type profileStore struct {
	mu       sync.Mutex
	snapshot *profileSnapshot
	inflight *inflightFetch
	client   *http.Client
}

func newProfileStore() *profileStore {
	return &profileStore{
		client: &http.Client{
			Timeout: fetchTimeout,
			CheckRedirect: func(_ *http.Request, _ []*http.Request) error {
				return errors.New("redirects are not allowed")
			},
		},
	}
}

func validateQuery(query string) (string, error) {
	trimmed := strings.TrimSpace(query)
	if trimmed == "" || len([]rune(query)) > maxQueryRunes {
		return "", errors.New("enter a keyword of 1–120 characters")
	}
	return trimmed, nil
}

func parseProfileSections(text string) ([]Section, error) {
	if !strings.HasPrefix(text, "# Ricky") {
		return nil, errors.New("unexpected profile content")
	}
	lines := strings.Split(text, "\n")
	var sections []Section
	var currentTitle string
	var bodyLines []string

	flush := func() {
		if currentTitle == "" || currentTitle == "Retrieval Index" {
			return
		}
		body := strings.TrimSpace(strings.Join(bodyLines, "\n"))
		if body != "" {
			sections = append(sections, Section{Title: currentTitle, Body: body})
		}
	}

	for _, line := range lines {
		if strings.HasPrefix(line, "## ") || strings.HasPrefix(line, "### ") {
			flush()
			currentTitle = strings.TrimSpace(strings.TrimLeft(line, "#"))
			bodyLines = nil
			continue
		}
		if currentTitle != "" {
			bodyLines = append(bodyLines, line)
		}
	}
	flush()
	return sections, nil
}

func (s *profileStore) fetchProfile(ctx context.Context) (*profileSnapshot, error) {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, profileSourceURL, nil)
	if err != nil {
		return nil, err
	}
	req.Header.Set("User-Agent", "wuse-cli/"+version)

	resp, err := s.client.Do(req)
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()

	if resp.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("HTTP %d", resp.StatusCode)
	}

	raw, err := io.ReadAll(io.LimitReader(resp.Body, maxProfileBytes+1))
	if err != nil {
		return nil, err
	}
	if len(raw) > maxProfileBytes {
		return nil, errors.New("profile exceeds size limit")
	}

	text := string(raw)
	sections, err := parseProfileSections(text)
	if err != nil {
		return nil, err
	}
	sum := sha256.Sum256(raw)
	return &profileSnapshot{
		sections:  sections,
		fetchedAt: time.Now().UTC(),
		sha256:    hex.EncodeToString(sum[:]),
	}, nil
}

func (s *profileStore) getSnapshot(ctx context.Context) (*profileSnapshot, bool, error) {
	s.mu.Lock()
	if s.snapshot != nil && time.Since(s.snapshot.fetchedAt) < cacheTTL {
		snap := s.snapshot
		s.mu.Unlock()
		return snap, true, nil
	}
	if s.inflight != nil {
		call := s.inflight
		s.mu.Unlock()
		select {
		case <-call.done:
			if call.err != nil {
				return nil, false, call.err
			}
			return call.snap, false, nil
		case <-ctx.Done():
			return nil, false, ctx.Err()
		}
	}

	call := &inflightFetch{done: make(chan struct{})}
	s.inflight = call
	s.mu.Unlock()

	snap, err := s.fetchProfile(ctx)
	call.snap = snap
	call.err = err

	s.mu.Lock()
	if err == nil {
		s.snapshot = snap
	}
	s.inflight = nil
	close(call.done)
	s.mu.Unlock()

	if err != nil {
		return nil, false, err
	}
	return snap, false, nil
}

func (s *profileStore) cacheMeta() (cached bool, fetchedAt string) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.snapshot != nil && time.Since(s.snapshot.fetchedAt) < cacheTTL {
		return true, s.snapshot.fetchedAt.Format(time.RFC3339)
	}
	return false, ""
}

func (s *profileStore) search(ctx context.Context, query string) (SearchResult, error) {
	trimmed, err := validateQuery(query)
	if err != nil {
		return SearchResult{}, err
	}

	snap, cached, err := s.getSnapshot(ctx)
	if err != nil {
		return SearchResult{}, err
	}

	term := strings.ToLower(trimmed)
	type scored struct {
		section Section
		score   int
		index   int
	}
	var hits []scored
	for i, sec := range snap.sections {
		score := 0
		if strings.Contains(strings.ToLower(sec.Title), term) {
			score += 2
		}
		if strings.Contains(strings.ToLower(sec.Body), term) {
			score++
		}
		if score > 0 {
			hits = append(hits, scored{section: sec, score: score, index: i})
		}
	}

	sort.Slice(hits, func(i, j int) bool {
		if hits[i].score != hits[j].score {
			return hits[i].score > hits[j].score
		}
		return hits[i].index < hits[j].index
	})

	limit := len(hits)
	if limit > maxMatches {
		limit = maxMatches
	}
	matches := make([]Section, 0, limit)
	for i := 0; i < limit; i++ {
		matches = append(matches, hits[i].section)
	}

	return SearchResult{
		Source:    profileSourceURL,
		SHA256:    snap.sha256,
		FetchedAt: snap.fetchedAt.Format(time.RFC3339),
		Cached:    cached,
		Matches:   matches,
	}, nil
}
