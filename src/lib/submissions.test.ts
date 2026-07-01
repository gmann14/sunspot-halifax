import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'

// Store the original env value so we can restore it
const ORIGINAL_KEY = process.env.NEXT_PUBLIC_WEB3FORMS_KEY

beforeEach(() => {
  vi.restoreAllMocks()
})

afterEach(() => {
  process.env.NEXT_PUBLIC_WEB3FORMS_KEY = ORIGINAL_KEY
})

describe('isWeb3FormsConfigured', () => {
  it('returns false when env var is not set', async () => {
    // Why: when the deployer hasn't set NEXT_PUBLIC_WEB3FORMS_KEY,
    // the module should report "not configured" so modals can show
    // a disabled state instead of firing a doomed request.
    delete process.env.NEXT_PUBLIC_WEB3FORMS_KEY
    const { isWeb3FormsConfigured } = await import('./submissions')
    expect(isWeb3FormsConfigured()).toBe(false)
  })

  it('returns false when env var is the placeholder key', async () => {
    // Why: the placeholder 'YOUR_WEB3FORMS_ACCESS_KEY' is the default
    // in .env.example; shipping code should treat it the same as unset.
    process.env.NEXT_PUBLIC_WEB3FORMS_KEY = 'YOUR_WEB3FORMS_ACCESS_KEY'
    const { isWeb3FormsConfigured } = await import('./submissions')
    expect(isWeb3FormsConfigured()).toBe(false)
  })

  it('returns false when env var is the lowercase example placeholder', async () => {
    // Why: .env.example documents a lowercase placeholder, so local
    // installs should still show the disabled state until a real key
    // replaces that exact template value.
    process.env.NEXT_PUBLIC_WEB3FORMS_KEY = 'your-web3forms-access-key'
    const { isWeb3FormsConfigured } = await import('./submissions')
    expect(isWeb3FormsConfigured()).toBe(false)
  })

  it('returns true when env var is a real key', async () => {
    // Why: once the owner provisions a key, the modals must return to
    // their normal interactive state.
    process.env.NEXT_PUBLIC_WEB3FORMS_KEY = '  a-real-web3forms-key-12345  '
    const { isWeb3FormsConfigured } = await import('./submissions')
    expect(isWeb3FormsConfigured()).toBe(true)
  })
})

describe('sendSubmission', () => {
  it('returns false without making a fetch when key is unset', async () => {
    // Why: an unconfigured key should short-circuit before any network
    // request, so the user gets a silent failure (the modal handles the
    // disabled state) and no doomed HTTP call is made.
    delete process.env.NEXT_PUBLIC_WEB3FORMS_KEY
    const fetchSpy = vi.fn()
    vi.stubGlobal('fetch', fetchSpy)

    const { sendSubmission } = await import('./submissions')
    const result = await sendSubmission({
      venue_name: 'Test Venue',
      submission_type: 'new_patio',
    })

    expect(result).toBe(false)
    expect(fetchSpy).not.toHaveBeenCalled()
  })

  it('returns false without making a fetch when key is the placeholder', async () => {
    // Why: same as above — documented placeholders should short-circuit
    // just like unset so template env files cannot send doomed requests.
    process.env.NEXT_PUBLIC_WEB3FORMS_KEY = 'your-web3forms-access-key'
    const fetchSpy = vi.fn()
    vi.stubGlobal('fetch', fetchSpy)

    const { sendSubmission } = await import('./submissions')
    const result = await sendSubmission({
      venue_name: 'Test Venue',
      submission_type: 'new_patio',
    })

    expect(result).toBe(false)
    expect(fetchSpy).not.toHaveBeenCalled()
  })
})
