import react from '@vitejs/plugin-react'
import fs from 'node:fs'
import path from 'node:path'
import { defineConfig, type Plugin } from 'vite'

/**
 * 개발 서버 전용: 엔진이 만든 로컬 서재(data/library)를 /library 로 보여 준다.
 * `npm run dev` 후 http://localhost:5173/?local 로 열면 Drive 로그인 없이 미리 볼 수 있다.
 * 배포 빌드에는 포함되지 않는다 (개인 사진이 GitHub 에 올라가지 않음).
 */
function localLibrary(): Plugin {
  const root = path.resolve(process.env.LIBRARY_DIR || path.join(__dirname, '..', 'data', 'library'))
  const types: Record<string, string> = { '.json': 'application/json', '.webp': 'image/webp', '.pdf': 'application/pdf' }
  return {
    name: 'local-library',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use('/library', (req, res, next) => {
        const rel = decodeURIComponent((req.url || '/').split('?')[0])
        const file = path.resolve(root, '.' + rel)
        if (!file.startsWith(root) || !fs.existsSync(file) || !fs.statSync(file).isFile()) return next()
        res.setHeader('Content-Type', types[path.extname(file)] || 'application/octet-stream')
        fs.createReadStream(file).pipe(res)
      })
    },
  }
}

export default defineConfig({
  // GitHub Pages: https://<사용자>.github.io/<저장소>/ → VITE_BASE=/<저장소>/
  base: process.env.VITE_BASE || './',
  plugins: [react(), localLibrary()],
})