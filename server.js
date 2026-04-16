const express = require('express');
const httpProxy = require('http-proxy');

const app = express();
const PORT = process.env.PORT || 3000;

// Initialize the proxy server
const proxy = httpProxy.createProxyServer({
    ws: true,           // Allow WebSockets (needed for chat apps/games)
    changeOrigin: true  // Spoof the origin so the target thinks we are a normal user
});

// --- CRITICAL SECURITY HEADER STRIPPING ---
// This is the magic that allows sites to be iframed.
// We strip the headers that websites use to block proxying.
proxy.on('proxyRes', function (proxyRes, req, res) {
    delete proxyRes.headers['x-frame-options'];
    delete proxyRes.headers['content-security-policy'];
    delete proxyRes.headers['x-content-type-options'];
    proxyRes.headers['access-control-allow-origin'] = '*';
});

// Error handling to prevent the server from crashing on a bad link
proxy.on('error', function (err, req, res) {
    console.error("Proxy Error:", err.message);
    if (res.writeHead) {
        res.writeHead(500, { 'Content-Type': 'text/plain' });
    }
    res.end('Proxy encountered an error: ' + err.message);
});

// --- FRONTEND UI ---
// We serve the proxy UI directly from the backend server
const frontendHTML = `
<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Google Drive</title> <!-- Cloaked Title -->
    <link rel="icon" href="https://ssl.gstatic.com/images/branding/product/1x/drive_2020q4_32dp.png">
    <script src="https://cdn.tailwindcss.com"></script>
    <style>
        body, html { height: 100%; margin: 0; overflow: hidden; }
        iframe { width: 100%; height: 100%; border: none; background: white; }
    </style>
</head>
<body class="bg-gray-900 flex flex-col font-sans">
    <div class="bg-gray-800 p-3 flex gap-2 border-b border-gray-700 shadow-lg z-10">
        <input 
            type="text" 
            id="url" 
            placeholder="Search or enter URL (e.g., chatgpt.com)" 
            class="flex-1 bg-gray-700 text-white px-4 py-2 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
            autocomplete="off"
            onkeypress="if(event.key === 'Enter') navigate()"
        >
        <button onclick="navigate()" class="bg-blue-600 hover:bg-blue-500 text-white px-6 py-2 rounded-md font-bold transition">
            Go
        </button>
        <button onclick="openStealth()" class="bg-purple-600 hover:bg-purple-500 text-white px-4 py-2 rounded-md font-bold transition" title="Open in about:blank">
            Stealth Tab
        </button>
    </div>
    <div class="flex-1 bg-gray-900" id="viewer-container">
        <iframe id="viewer" srcdoc="<div style='color:white; font-family:sans-serif; text-align:center; margin-top:50px;'><h1>Ready.</h1><p>Traffic is now routed through your custom Node.js backend.</p></div>"></iframe>
    </div>

    <script>
        function navigate() {
            let val = document.getElementById('url').value.trim();
            if (!val) return;
            
            // Format URL
            if (!/^https?:\\/\\//i.test(val)) {
                if (val.includes('.')) val = 'https://' + val;
                else val = 'https://duckduckgo.com/?q=' + encodeURIComponent(val);
            }

            // Route through our custom Node backend (/go/ endpoint)
            document.getElementById('viewer').src = '/go/' + val;
        }

        function openStealth() {
            let win = window.open('about:blank', '_blank');
            let doc = win.document;
            let html = document.documentElement.outerHTML;
            doc.open();
            doc.write(html);
            doc.close();
        }
    </script>
</body>
</html>
`;

// Route for the homepage
app.get('/', (req, res) => {
    res.send(frontendHTML);
});

// --- PROXY ENDPOINT ---
// This catches any request to /go/https://blocked-site.com and fetches it on the server
app.use('/go/*', (req, res) => {
    // Extract the target URL from the path
    const targetUrl = req.originalUrl.replace('/go/', '');
    
    if (!targetUrl.startsWith('http')) {
        return res.status(400).send('Invalid URL format.');
    }
    
    try {
        const targetObj = new URL(targetUrl);
        
        // Rewrite the internal request URL so the target server understands it
        req.url = targetObj.pathname + targetObj.search;
        
        // Command the proxy server to fetch the data
        proxy.web(req, res, { target: targetObj.origin });
    } catch (e) {
        res.status(400).send('Could not parse target URL.');
    }
});

app.listen(PORT, () => {
    console.log(`True Node.js Backend Proxy is running on port ${PORT}`);
});
