import { http, HttpResponse } from 'msw'
import { server } from './server'

const people = {
  Manager: { name: 'Aiko Mori', email: 'aiko.mori@toka.test' },
  Host: { name: 'Lena Fischer', email: 'lena.fischer@toka.test' },
  Kitchen: { name: 'Kenji Sato', email: 'kenji.sato@toka.test' },
}

/** Pretends a User with this Role is signed in. */
export function signInAs(role: keyof typeof people) {
  server.use(http.get('/api/staff/me', () => HttpResponse.json({ ...people[role], role })))
}
