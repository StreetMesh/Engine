import { defineConfig } from 'vite'

// The dev page opens an Experience from examples/, served as plain files beside it. It listens on IPv4's localhost at a
// fixed port, because a Quest reaches it through `adb reverse`, which forwards to 127.0.0.1 and not to IPv6's ::1.
export default defineConfig({
    root: '.',
    server: { host: '127.0.0.1', port: 5199, strictPort: true, open: '/dev/' },
})
