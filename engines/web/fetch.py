"""Loopback adapter for the guest OpenCode process. Only the browser knows the destination."""
import http.server
import socket
import sys


class Completions(http.server.BaseHTTPRequestHandler):
    def do_POST(self):
        if self.path != "/v1/chat/completions":
            return self.send_error(404)
        length = self.headers.get("Content-Length", "")
        if not length.isdecimal() or len(length) > 8 or not 0 < int(length) <= 8 * 1024**2:
            return self.send_error(413)
        self.connection.settimeout(180)
        with socket.socket(socket.AF_VSOCK, socket.SOCK_STREAM) as guest:
            guest.settimeout(180)
            guest.connect((2, int(sys.argv[1])))
            body = self.rfile.read(int(length))
            if len(body) != int(length):
                return self.send_error(400)
            guest.sendall(body)
            guest.shutdown(socket.SHUT_WR)
            while chunk := guest.recv(65536):
                self.wfile.write(chunk)


with http.server.ThreadingHTTPServer(("127.0.0.1", 0), Completions) as server:
    print(server.server_port, flush=True)
    server.serve_forever()
