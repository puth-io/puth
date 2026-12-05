package puth

import (
	"bufio"
	"crypto/rand"
	"crypto/sha1"
	"crypto/tls"
	"encoding/base64"
	"encoding/binary"
	"errors"
	"fmt"
	"io"
	"net"
	"net/http"
	"net/url"
	"strings"
	"sync"
)

// A WebSocket client for the portal socket of a Puth instance, which is all it is for.
//
// Rules:
//   - It speaks RFC 6455 without extensions: no compression, no subprotocols, and no proxies.
//   - Only text messages are exchanged. A message may come in fragments and has no size limit, because a
//     request carries its body.
//   - One goroutine reads. Writes come from the reader, which answers a ping, and from whoever answers a
//     request, so they are serialized.
type socket struct {
	connection net.Conn
	reader     *bufio.Reader

	writing sync.Mutex
	closing sync.Once
}

const (
	opContinuation = 0x0
	opText         = 0x1
	opBinary       = 0x2
	opClose        = 0x8
	opPing         = 0x9
	opPong         = 0xA
)

// Connects to a ws:// or wss:// URL.
func dial(address string) (*socket, error) {
	target, err := url.Parse(address)
	if err != nil {
		return nil, err
	}

	host := target.Host
	if target.Port() == "" {
		host = net.JoinHostPort(target.Hostname(), map[bool]string{true: "443", false: "80"}[target.Scheme == "wss"])
	}

	var connection net.Conn
	if target.Scheme == "wss" {
		connection, err = tls.Dial("tcp", host, &tls.Config{ServerName: target.Hostname()})
	} else {
		connection, err = net.Dial("tcp", host)
	}
	if err != nil {
		return nil, err
	}

	s := &socket{connection: connection, reader: bufio.NewReader(connection)}
	if err := s.handshake(target); err != nil {
		connection.Close()
		return nil, err
	}

	return s, nil
}

func (s *socket) handshake(target *url.URL) error {
	nonce := make([]byte, 16)
	if _, err := rand.Read(nonce); err != nil {
		return err
	}
	key := base64.StdEncoding.EncodeToString(nonce)

	request := "GET " + target.RequestURI() + " HTTP/1.1\r\n" +
		"Host: " + target.Host + "\r\n" +
		"Upgrade: websocket\r\n" +
		"Connection: Upgrade\r\n" +
		"Sec-WebSocket-Key: " + key + "\r\n" +
		"Sec-WebSocket-Version: 13\r\n\r\n"
	if _, err := io.WriteString(s.connection, request); err != nil {
		return err
	}

	response, err := http.ReadResponse(s.reader, &http.Request{Method: http.MethodGet})
	if err != nil {
		return err
	}
	// A response to an upgrade has no body.
	response.Body.Close()
	if response.StatusCode != http.StatusSwitchingProtocols {
		return fmt.Errorf("the instance answered %s instead of switching to a WebSocket", response.Status)
	}

	accept := sha1.Sum([]byte(key + "258EAFA5-E914-47DA-95CA-C5AB0DC85B11"))
	if response.Header.Get("Sec-WebSocket-Accept") != base64.StdEncoding.EncodeToString(accept[:]) {
		return errors.New("the instance did not accept the WebSocket key")
	}
	if !strings.EqualFold(response.Header.Get("Upgrade"), "websocket") {
		return errors.New("the instance did not upgrade to a WebSocket")
	}

	return nil
}

// Reads the next message. It returns an error once the connection is closed.
func (s *socket) read() ([]byte, error) {
	var message []byte

	for {
		final, opcode, payload, err := s.frame()
		if err != nil {
			return nil, err
		}

		switch opcode {
		case opPing:
			if err := s.send(opPong, payload); err != nil {
				return nil, err
			}
		case opPong:
		case opClose:
			_ = s.send(opClose, nil)
			s.close()
			return nil, io.EOF
		case opText, opBinary, opContinuation:
			message = append(message, payload...)
			if final {
				return message, nil
			}
		default:
			return nil, fmt.Errorf("the instance sent a WebSocket frame of the unknown kind %#x", opcode)
		}
	}
}

func (s *socket) frame() (final bool, opcode byte, payload []byte, err error) {
	var head [2]byte
	if _, err = io.ReadFull(s.reader, head[:]); err != nil {
		return
	}
	final, opcode = head[0]&0x80 != 0, head[0]&0x0F
	masked, length := head[1]&0x80 != 0, uint64(head[1]&0x7F)

	switch length {
	case 126:
		var extended [2]byte
		if _, err = io.ReadFull(s.reader, extended[:]); err != nil {
			return
		}
		length = uint64(binary.BigEndian.Uint16(extended[:]))
	case 127:
		var extended [8]byte
		if _, err = io.ReadFull(s.reader, extended[:]); err != nil {
			return
		}
		length = binary.BigEndian.Uint64(extended[:])
	}

	// A server does not mask, but one that does is still understood.
	var mask [4]byte
	if masked {
		if _, err = io.ReadFull(s.reader, mask[:]); err != nil {
			return
		}
	}

	payload = make([]byte, length)
	if _, err = io.ReadFull(s.reader, payload); err != nil {
		return
	}
	if masked {
		for index := range payload {
			payload[index] ^= mask[index%4]
		}
	}

	return
}

// Sends a text message.
func (s *socket) write(message []byte) error {
	return s.send(opText, message)
}

// Sends one frame, masked as a client has to.
func (s *socket) send(opcode byte, payload []byte) error {
	frame := make([]byte, 0, len(payload)+14)
	frame = append(frame, 0x80|opcode)
	switch {
	case len(payload) < 126:
		frame = append(frame, 0x80|byte(len(payload)))
	case len(payload) <= 0xFFFF:
		frame = append(frame, 0x80|126)
		frame = binary.BigEndian.AppendUint16(frame, uint16(len(payload)))
	default:
		frame = append(frame, 0x80|127)
		frame = binary.BigEndian.AppendUint64(frame, uint64(len(payload)))
	}

	var mask [4]byte
	if _, err := rand.Read(mask[:]); err != nil {
		return err
	}
	frame = append(frame, mask[:]...)
	for index, value := range payload {
		frame = append(frame, value^mask[index%4])
	}

	s.writing.Lock()
	defer s.writing.Unlock()
	_, err := s.connection.Write(frame)

	return err
}

// Closes the connection, which ends a read that waits.
func (s *socket) close() {
	s.closing.Do(func() {
		_ = s.send(opClose, nil)
		_ = s.connection.Close()
	})
}
