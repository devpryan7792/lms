import { serve } from '@hono/node-server'
import { Hono } from 'hono'

const app = new Hono()

app.get('/', (c) => c.json({ status: 'LMS backend running' }))
app.get('/health', (c) => c.json({ status: 'ok', version: '1.0' }))

serve({ fetch: app.fetch, port: 3001 }, () => {
  console.log('Backend running on http://localhost:3001')
})
