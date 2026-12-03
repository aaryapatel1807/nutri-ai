// /login never existed as a route — the sign-in form lives on '/'.
// Old links and bookmarks (and the old sidebar logout) landed on a 404,
// so redirect here instead of leaving a dead URL.
import { redirect } from 'next/navigation'

export default function LoginPage() {
  redirect('/')
}
