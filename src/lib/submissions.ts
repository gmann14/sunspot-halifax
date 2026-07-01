/**
 * Community submissions via Web3Forms (https://web3forms.com) — a free
 * form-to-email service with no backend, replacing the old Supabase
 * user_submissions table.
 *
 * Setup: create a (free) access key at https://web3forms.com and set
 * NEXT_PUBLIC_WEB3FORMS_KEY in your environment. Submissions arrive as
 * emails to the address the key is registered to. Until the key is set,
 * submodules show a disabled state with "submissions coming soon" copy
 * instead of firing a doomed request.
 */

const WEB3FORMS_ENDPOINT = 'https://api.web3forms.com/submit'

const PLACEHOLDER_KEYS = new Set([
  'YOUR_WEB3FORMS_ACCESS_KEY',
  'your-web3forms-access-key',
])

function getAccessKey(): string | null {
  const key = process.env.NEXT_PUBLIC_WEB3FORMS_KEY?.trim()
  if (!key || PLACEHOLDER_KEYS.has(key)) return null
  return key
}

/**
 * Returns true when a real Web3Forms key is configured and submissions
 * will actually be sent. Returns false in development until the owner
 * provisions a key.
 */
export function isWeb3FormsConfigured(): boolean {
  return getAccessKey() !== null
}

export interface SubmissionPayload {
  venue_name: string
  submission_type: 'new_patio' | 'correction' | 'closure_report'
  details?: string | null
  venue_id?: string | null
  /** Honeypot value — if a bot filled it, we silently "succeed" without sending. */
  honeypot?: string
}

/**
 * Send a submission. Resolves true on success, false on failure.
 */
export async function sendSubmission(payload: SubmissionPayload): Promise<boolean> {
  // Honeypot spam check — silently accept to avoid tipping off bots
  if (payload.honeypot) return true

  if (!payload.venue_name || !payload.submission_type) return false

  const accessKey = getAccessKey()
  if (!accessKey) return false

  try {
    const res = await fetch(WEB3FORMS_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({
        access_key: accessKey,
        subject: `SunSpot Halifax — ${payload.submission_type}: ${payload.venue_name}`,
        from_name: 'SunSpot Halifax',
        venue_name: payload.venue_name,
        venue_id: payload.venue_id ?? '',
        submission_type: payload.submission_type,
        details: payload.details ?? '',
        // Web3Forms' own server-side honeypot field
        botcheck: payload.honeypot ?? '',
      }),
      signal: AbortSignal.timeout(15_000),
    })

    if (!res.ok) return false
    const data = (await res.json()) as { success?: boolean }
    return data?.success === true
  } catch {
    return false
  }
}
