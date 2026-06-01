import { serve } from '@hono/node-server'
import { Hono } from 'hono'

const app = new Hono()

app.get('/', (c) => c.json({ status: 'LMS backend running' }))
app.get('/health', (c) => c.json({ status: 'ok', version: '0.1.0' }))

const port = Number(process.env.PORT) || 3001

serve({ fetch: app.fetch, port }, () => {
  console.info(`Backend running on http://localhost:${port}`)
})

export default app
