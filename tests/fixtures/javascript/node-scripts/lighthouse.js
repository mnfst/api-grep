#!/usr/bin/env node

const API_KEY = process.env.LIGHTHOUSE_API_KEY
const BASE_URL = 'https://api.example-lighthouse.io/api'

async function api(method, path, body) {
  const res = await fetch(`${BASE_URL}${path}`, {
    method,
    headers: { Authorization: `Bearer ${API_KEY}`, 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  })
  return res.json()
}

async function main() {
  const [cmd, id] = process.argv.slice(2)
  if (cmd === 'list') console.log(await api('GET', '/items'))
  if (cmd === 'get') console.log(await api('GET', `/items/${id}`))
  if (cmd === 'create') console.log(await api('POST', '/items', { name: id }))
}

main()
