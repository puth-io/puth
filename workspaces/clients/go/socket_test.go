package puth

import (
	"bufio"
	"bytes"
	"crypto/sha1"
	"encoding/base64"
	"encoding/binary"
	"io"
	"net"
	"net/http"
	"strings"
	"testing"
)

// The server side of one WebSocket connection, which sends the frames a test gives it byte by byte.
type peer struct {
	connection net.Conn
	reader     *bufio.Reader
}

// Accepts the connection of dial and hands its peer to the test.
func connect(t *testing.T) (*socket, *peer) {
	t.Helper()

	listener, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { listener.Close() })

	peers := make(chan *peer, 1)
	go func() {
		connection, err := listener.Accept()
		if err != nil {
			return
		}
		reader := bufio.NewReader(connection)
		request, err := http.ReadRequest(reader)
		if err != nil {
			return
		}
		accept := sha1.Sum([]byte(request.Header.Get("Sec-WebSocket-Key") + "258EAFA5-E914-47DA-95CA-C5AB0DC85B11"))
		io.WriteString(connection, "HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n"+
			"Sec-WebSocket-Accept: "+base64.StdEncoding.EncodeToString(accept[:])+"\r\n\r\n")
		peers <- &peer{connection, reader}
	}()

	socket, err := dial("ws://" + listener.Addr().String() + "/portal/socket?context=1")
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(socket.close)

	return socket, <-peers
}

// Sends a frame as a server does, without a mask.
func (p *peer) send(final bool, opcode byte, payload []byte) {
	head := []byte{opcode}
	if final {
		head[0] |= 0x80
	}
	switch {
	case len(payload) < 126:
		head = append(head, byte(len(payload)))
	case len(payload) <= 0xFFFF:
		head = binary.BigEndian.AppendUint16(append(head, 126), uint16(len(payload)))
	default:
		head = binary.BigEndian.AppendUint64(append(head, 127), uint64(len(payload)))
	}
	p.connection.Write(append(head, payload...))
}

// Reads a frame of the client, which has to be masked.
func (p *peer) receive(t *testing.T) (opcode byte, payload []byte) {
	t.Helper()

	head := make([]byte, 2)
	if _, err := io.ReadFull(p.reader, head); err != nil {
		t.Fatal(err)
	}
	if head[1]&0x80 == 0 {
		t.Fatal("the client sent a frame without a mask")
	}

	length := uint64(head[1] & 0x7F)
	switch length {
	case 126:
		extended := make([]byte, 2)
		io.ReadFull(p.reader, extended)
		length = uint64(binary.BigEndian.Uint16(extended))
	case 127:
		extended := make([]byte, 8)
		io.ReadFull(p.reader, extended)
		length = binary.BigEndian.Uint64(extended)
	}

	mask := make([]byte, 4)
	io.ReadFull(p.reader, mask)
	payload = make([]byte, length)
	if _, err := io.ReadFull(p.reader, payload); err != nil {
		t.Fatal(err)
	}
	for index := range payload {
		payload[index] ^= mask[index%4]
	}

	return head[0] & 0x0F, payload
}

func TestTheSocketExchangesMessagesOfEverySize(t *testing.T) {
	socket, peer := connect(t)

	// The three ways a frame says how long it is.
	for _, size := range []int{5, 125, 126, 0xFFFF, 0x10000, 300_000} {
		message := bytes.Repeat([]byte("a"), size)

		go peer.send(true, opText, message)
		if received, err := socket.read(); err != nil || !bytes.Equal(received, message) {
			t.Fatalf("a message of %d bytes was read as %d bytes: %v", size, len(received), err)
		}

		go socket.write(message)
		if opcode, received := peer.receive(t); opcode != opText || !bytes.Equal(received, message) {
			t.Fatalf("a message of %d bytes was written as %d bytes of kind %#x", size, len(received), opcode)
		}
	}
}

func TestTheSocketJoinsFragmentsAndAnswersAPingBetweenThem(t *testing.T) {
	socket, peer := connect(t)

	go func() {
		peer.send(false, opText, []byte("Hel"))
		peer.send(true, opPing, []byte("alive?"))
		peer.send(false, opContinuation, []byte("lo "))
		peer.send(true, opContinuation, []byte("World"))
	}()

	if message, err := socket.read(); err != nil || string(message) != "Hello World" {
		t.Fatalf("the fragments were read as %q: %v", message, err)
	}
	if opcode, payload := peer.receive(t); opcode != opPong || string(payload) != "alive?" {
		t.Errorf("the ping was answered with %q of kind %#x", payload, opcode)
	}
}

func TestTheSocketEndsWhenTheServerClosesIt(t *testing.T) {
	socket, peer := connect(t)

	go peer.send(true, opClose, nil)

	if _, err := socket.read(); err != io.EOF {
		t.Errorf("reading a closed socket returned %v", err)
	}
	if opcode, _ := peer.receive(t); opcode != opClose {
		t.Errorf("the close was answered with a frame of kind %#x", opcode)
	}
}

func TestTheSocketRefusesAServerThatDoesNotUpgrade(t *testing.T) {
	listener, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	defer listener.Close()
	go http.Serve(listener, http.NotFoundHandler())

	if _, err := dial("ws://" + listener.Addr().String() + "/portal/socket"); err == nil || !strings.Contains(err.Error(), "404") {
		t.Errorf("the connection ended with %v", err)
	}
}
