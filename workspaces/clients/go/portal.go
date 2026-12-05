package puth

import (
	"bytes"
	"context"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"net/http"
	"net/url"
	"strings"
	"sync"
)

// The portal lets the test answer the requests of its browsers, so the application under test needs no server
// and shares its state with the test.
//
// Rules:
//   - The instance sends every request of a browser to the URL of the portal over one socket, as it happens,
//     and takes the responses in any order. A goroutine reads the socket and only moves the requests into a
//     queue. It never runs a handler.
//   - By default a handler runs on the goroutine of the test: every call of the client waits for the instance
//     in a loop that also answers what is queued (session.call). So a handler runs one at a time and only while
//     the test is inside a call of this package, and the test and its handlers never run at once. t.Fatal and a
//     panic in a handler are those of the test.
//   - With Concurrent every request is answered on a goroutine of its own, at any time. A panic of a handler is
//     recovered, fails the request in the browser and is reported with t.Errorf. The cleanup of the test waits
//     for the handlers that still run, because none may use t or the application after the test.
//   - The URL belongs to the context of the test, the handler to the browser. A request is routed by the id of
//     the browser that the instance names on it, which is also the one of the tabs and frames of that browser.
//   - The context of a request is cancelled when the browser gave up on it and when the test ends. A request
//     that was cancelled before its handler ran is dropped.
//
// Messages are JSON text frames, see workspaces/puth/src/utils/PortalSocket.ts:
//
//	server -> client  { type: 'ready' }
//	server -> client  { type: 'request', request }
//	server -> client  { type: 'cancel', psuri }
//	client -> server  { type: 'response', response }
type portal struct {
	s          *session
	url        string
	concurrent bool
	socket     *socket
	// Closed when the goroutine that reads the socket ended.
	read chan struct{}
	// Signals the goroutine of the test that a request was queued.
	arrived chan struct{}

	mu       sync.Mutex
	queued   []*request
	handlers map[string]http.Handler
	pending  map[string]context.CancelFunc
	// The handlers of Concurrent that still run.
	running sync.WaitGroup
}

// A request of a browser, as the instance sends it.
type request struct {
	Psuri   string         `json:"psuri"`
	Browser string         `json:"browser"`
	URL     string         `json:"url"`
	Method  string         `json:"method"`
	Headers map[string]any `json:"headers"`
	// The body as base64.
	Data string `json:"data"`

	ctx context.Context
}

// Portal answers the requests of the browser to the URL with the handler, inside the test, and resolves paths
// like Visit("/login") against the URL.
//
// The request has its absolute URL and a context that is cancelled when the browser gave up on it. [BrowserID]
// returns the browser that sent it. Every browser of a test has the same URL; the handler may differ.
func Portal(url string, handler http.Handler) Option {
	return func(s *settings) {
		s.portalURL = strings.TrimRight(url, "/")
		s.handler = handler
	}
}

// Concurrent answers every request of the portal on a goroutine of its own, at any time, instead of on the
// goroutine of the test while it is inside a call of this package.
//
// A test needs it when a page must be answered while the test does something else, or when a handler does not
// return, like one that streams events. In return t.Fatal, and the mock libraries that call it, don't work
// inside a handler, and what the test and its handlers share needs a lock.
func Concurrent() Option {
	return func(s *settings) { s.concurrent = true }
}

type browserIDKey struct{}

// BrowserID returns the [Browser.ID] of the browser that sent a request of the portal.
func BrowserID(r *http.Request) string {
	id, _ := r.Context().Value(browserIDKey{}).(string)

	return id
}

func connectPortal(s *session, settings *settings) (*portal, error) {
	address := "ws" + strings.TrimPrefix(s.instance, "http") + "/portal/socket?context=" + url.QueryEscape(s.rep.ID)
	socket, err := dial(address)
	if err != nil {
		return nil, fmt.Errorf("the portal socket could not be connected: %w", err)
	}
	// The instance sends its requests here from its first message on.
	if _, err := socket.read(); err != nil {
		socket.close()
		return nil, fmt.Errorf("the portal socket was closed by the instance: %w", err)
	}

	p := &portal{
		s:          s,
		url:        settings.portalURL,
		concurrent: settings.concurrent,
		socket:     socket,
		read:       make(chan struct{}),
		arrived:    make(chan struct{}, 1),
		handlers:   map[string]http.Handler{},
		pending:    map[string]context.CancelFunc{},
	}
	go p.receive()

	return p, nil
}

func (p *portal) handle(browser string, handler http.Handler) {
	p.mu.Lock()
	defer p.mu.Unlock()
	p.handlers[browser] = handler
}

// Moves the messages of the instance off the socket until it closes.
func (p *portal) receive() {
	defer close(p.read)

	for {
		data, err := p.socket.read()
		if err != nil {
			return
		}

		var message struct {
			Type    string   `json:"type"`
			Request *request `json:"request"`
			Psuri   string   `json:"psuri"`
		}
		if json.Unmarshal(data, &message) != nil {
			continue
		}

		switch {
		case message.Type == "request" && message.Request != nil:
			item := message.Request
			ctx, cancel := context.WithCancel(context.WithValue(context.Background(), browserIDKey{}, item.Browser))
			item.ctx = ctx

			p.mu.Lock()
			p.pending[item.Psuri] = cancel
			if !p.concurrent {
				p.queued = append(p.queued, item)
			}
			p.mu.Unlock()

			if p.concurrent {
				p.running.Go(func() { p.answer(item) })
			} else {
				select {
				case p.arrived <- struct{}{}:
				default:
				}
			}
		// The browser gave up on the request, so its response would go nowhere.
		case message.Type == "cancel":
			p.mu.Lock()
			cancel := p.pending[message.Psuri]
			p.mu.Unlock()
			if cancel != nil {
				cancel()
			}
		}
	}
}

// The next request that waits for the goroutine of the test, or nil.
func (p *portal) next() *request {
	p.mu.Lock()
	defer p.mu.Unlock()

	if len(p.queued) == 0 {
		return nil
	}
	item := p.queued[0]
	p.queued = p.queued[1:]

	return item
}

// Answers a request with the handler of its browser.
func (p *portal) answer(item *request) {
	defer func() {
		p.mu.Lock()
		cancel := p.pending[item.Psuri]
		delete(p.pending, item.Psuri)
		p.mu.Unlock()
		if cancel != nil {
			cancel()
		}
	}()

	if item.ctx.Err() != nil {
		return
	}

	response := p.respond(item)
	response["type"] = "PortalResponse"
	response["psuri"] = item.Psuri
	encoded, err := json.Marshal(map[string]any{"type": "response", "response": response})
	if err == nil {
		// A socket that closed has failed the request in the browser already.
		_ = p.socket.write(encoded)
	}
}

func (p *portal) respond(item *request) (response map[string]any) {
	p.mu.Lock()
	handler := p.handlers[item.Browser]
	p.mu.Unlock()
	if handler == nil {
		return failure(fmt.Sprintf("No handler answers the browser [%s] of this request.", item.Browser))
	}

	body, err := base64.StdEncoding.DecodeString(item.Data)
	if err != nil {
		return failure("The body of the portal request is not base64.")
	}
	sent, err := http.NewRequestWithContext(item.ctx, item.Method, item.URL, bytes.NewReader(body))
	if err != nil {
		return failure(fmt.Sprintf("The portal request is not valid: %v", err))
	}
	for name, value := range item.Headers {
		switch value := value.(type) {
		case string:
			sent.Header.Set(name, value)
		case []any:
			for _, single := range value {
				sent.Header.Add(name, fmt.Sprint(single))
			}
		}
	}
	// As a server receives it. The instance leaves the host out, which is the one of the URL.
	if host := sent.Header.Get("Host"); host != "" {
		sent.Host = host
	}
	sent.RequestURI = sent.URL.RequestURI()
	sent.RemoteAddr = "127.0.0.1:0"

	if p.concurrent {
		// On the goroutine of the test a panic is one of the test. Here it would end the whole test binary.
		defer func() {
			if panicked := recover(); panicked != nil {
				p.s.t.Errorf("puth: the portal handler panicked while answering %s %s: %v", item.Method, item.URL, panicked)
				response = failure(fmt.Sprintf("The portal handler panicked: %v", panicked))
			}
		}()
	}

	recorded := &recorder{header: http.Header{}}
	handler.ServeHTTP(recorded, sent)

	return recorded.response()
}

// The answer for a request that no handler answered, which fails in the browser.
func failure(message string) map[string]any {
	return map[string]any{"error": map[string]any{"reason": "Failed", "message": message}}
}

// Stops answering: closes the socket, cancels what is still pending and waits for the handlers that run.
func (p *portal) close() {
	p.socket.close()
	<-p.read

	p.mu.Lock()
	p.queued = nil
	for _, cancel := range p.pending {
		cancel()
	}
	p.mu.Unlock()

	p.running.Wait()
}

// What a handler wrote, as the response of a portal request.
type recorder struct {
	header http.Header
	status int
	body   bytes.Buffer
}

func (r *recorder) Header() http.Header {
	return r.header
}

func (r *recorder) WriteHeader(status int) {
	if r.status == 0 {
		r.status = status
	}
}

func (r *recorder) Write(data []byte) (int, error) {
	if r.status == 0 {
		r.status = http.StatusOK
	}

	return r.body.Write(data)
}

// A handler that streams gets its whole body sent when it returned.
func (r *recorder) Flush() {}

func (r *recorder) response() map[string]any {
	if r.status == 0 {
		r.status = http.StatusOK
	}
	// As net/http does for a handler that set none.
	if r.header.Get("Content-Type") == "" && r.body.Len() > 0 {
		r.header.Set("Content-Type", http.DetectContentType(r.body.Bytes()))
	}

	return map[string]any{
		"status":  r.status,
		"headers": r.header,
		"body":    base64.StdEncoding.EncodeToString(r.body.Bytes()),
	}
}
