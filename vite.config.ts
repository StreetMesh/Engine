import { defineConfig } from 'vite'

// The dev page opens an Experience from examples/, served as plain files beside it.
export default defineConfig({
    root: '.',
    server: { open: '/dev/' },
})
