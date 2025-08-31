#!/usr/bin/env python3
"""
Simple development server for CapCut Clone Web Video Editor
Serves the application with proper MIME types and CORS headers
"""

import http.server
import socketserver
import os
import webbrowser
from urllib.parse import urlparse

PORT = 8000

class CustomHTTPRequestHandler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=os.getcwd(), **kwargs)
    
    def end_headers(self):
        # Add CORS headers for cross-origin requests
        self.send_header('Cross-Origin-Embedder-Policy', 'require-corp')
        self.send_header('Cross-Origin-Opener-Policy', 'same-origin')
        self.send_header('Access-Control-Allow-Origin', '*')
        self.send_header('Access-Control-Allow-Methods', 'GET, POST, OPTIONS')
        self.send_header('Access-Control-Allow-Headers', '*')
        super().end_headers()
    
    def guess_type(self, path):
        # Ensure proper MIME types for JavaScript modules
        mimetype, encoding = super().guess_type(path)
        if path.endswith('.js'):
            return 'application/javascript', encoding
        elif path.endswith('.mjs'):
            return 'application/javascript', encoding
        elif path.endswith('.wasm'):
            return 'application/wasm', encoding
        return mimetype, encoding
    
    def log_message(self, format, *args):
        # Custom log format
        print(f"[{self.log_date_time_string()}] {format % args}")

def main():
    handler = CustomHTTPRequestHandler
    
    try:
        with socketserver.TCPServer(("", PORT), handler) as httpd:
            print(f"🎬 CapCut Clone Video Editor")
            print(f"🌐 Server running at: http://localhost:{PORT}")
            print(f"📁 Serving directory: {os.getcwd()}")
            print(f"🚀 Opening browser...")
            print(f"⚠️  Make sure you're using Chrome 113+ or Edge 113+ for WebGPU support")
            print(f"🛑 Press Ctrl+C to stop the server\n")
            
            # Open browser automatically
            webbrowser.open(f'http://localhost:{PORT}')
            
            httpd.serve_forever()
            
    except KeyboardInterrupt:
        print(f"\n🛑 Server stopped by user")
    except OSError as e:
        if e.errno == 48:  # Address already in use
            print(f"❌ Port {PORT} is already in use. Please try a different port or stop the existing server.")
        else:
            print(f"❌ Error starting server: {e}")
    except Exception as e:
        print(f"❌ Unexpected error: {e}")

if __name__ == "__main__":
    main()
