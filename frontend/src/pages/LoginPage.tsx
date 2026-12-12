import { useState, type FormEvent } from 'react'
import { Eye, EyeOff, Info, Lock, LogIn, User } from 'lucide-react'
import { Navigate, useLocation, useNavigate } from 'react-router-dom'
import { AuthSplitShell } from '../components/auth/AuthSplitShell'
import { ErrorState } from '../components/ui'
import { useAuth } from '../context/useAuth'
import { toUserErrorMessage } from '../services/apiClient'

const REMEMBERED_ID_KEY = 'bridgex_remember_identifier'

function readRememberedIdentifier(): string {
  try {
    return window.localStorage.getItem(REMEMBERED_ID_KEY) ?? ''
  } catch {
    return ''
  }
}

export function LoginPage() {
  const { status, login, sessionMessage, clearSessionMessage } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()

  const rawFrom = (location.state as { from?: { pathname?: string } } | null)?.from?.pathname
  const redirectTo = rawFrom && rawFrom !== '/' && rawFrom !== '/login' ? rawFrom : '/overview'

  const [initialRemembered] = useState(readRememberedIdentifier)
  const [identifier, setIdentifier] = useState(initialRemembered)
  const [password, setPassword] = useState('')
  const [rememberMe, setRememberMe] = useState(() => Boolean(initialRemembered))
  const [showPassword, setShowPassword] = useState(false)
  const [showResetHint, setShowResetHint] = useState(false)
  const [validationError, setValidationError] = useState<string | null>(null)
  const [submitError, setSubmitError] = useState<string | null>(null)
  const [isSubmitting, setIsSubmitting] = useState(false)

  if (status === 'authenticated') {
    return <Navigate to={redirectTo} replace />
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    clearSessionMessage()
    setSubmitError(null)

    const cleanId = identifier.trim()
    if (!cleanId) {
      setValidationError('Enter your registered email address or username.')
      return
    }
    if (!password) {
      setValidationError('Enter your account password.')
      return
    }

    try {
      if (rememberMe) {
        window.localStorage.setItem(REMEMBERED_ID_KEY, cleanId)
      } else {
        window.localStorage.removeItem(REMEMBERED_ID_KEY)
      }
    } catch {
      // Ignore storage restrictions
    }

    setValidationError(null)
    setIsSubmitting(true)
    try {
      await login({ identifier: cleanId, password })
      navigate(redirectTo, { replace: true })
    } catch (err) {
      setSubmitError(toUserErrorMessage(err, 'Authentication failed.'))
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <AuthSplitShell>
      <div className="mb-6">
        <h2 className="text-[28px] font-bold tracking-tight text-[#0f172a]">Sign In</h2>
        <p className="mt-1 text-[14px] text-[#64748b]">
          Welcome back! Please sign in to continue...
        </p>
      </div>

      {sessionMessage && (
        <div
          role="status"
          className="mb-4 flex items-start gap-2 rounded-[10px] border border-[#cbd5e1] bg-[#f8fafc] px-3.5 py-2.5 text-xs text-[#334155]"
        >
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-[#f97316]" aria-hidden="true" />
          <span>{sessionMessage}</span>
        </div>
      )}

      {(validationError || submitError) && (
        <div className="mb-4">
          <ErrorState
            compact
            title="Sign In Issue"
            message={validationError || submitError || 'Please verify your credentials.'}
          />
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-4" noValidate>
        <div>
          <label
            htmlFor="login-identifier"
            className="mb-1.5 block text-[13px] font-medium text-[#475569]"
          >
            Username or Email
          </label>
          <div className="relative">
            <User
              className="pointer-events-none absolute left-[15px] top-1/2 h-[18px] w-[18px] -translate-y-1/2 text-[#94a3b8]"
              aria-hidden="true"
            />
            <input
              id="login-identifier"
              name="identifier"
              type="text"
              autoComplete="username"
              required
              placeholder="Username or email"
              value={identifier}
              onChange={(e) => setIdentifier(e.target.value)}
              className="w-full rounded-[12px] border-[1.5px] border-[#e2e8f0] bg-[#f8fafc] py-[13px] pl-[46px] pr-4 text-[15px] text-[#0f172a] outline-none transition-all placeholder:text-[#94a3b8] focus:border-[#f97316] focus:bg-white focus:shadow-[0_0_0_4px_rgba(249,115,22,0.12)]"
            />
          </div>
        </div>

        <div>
          <label
            htmlFor="login-password"
            className="mb-1.5 block text-[13px] font-medium text-[#475569]"
          >
            Password
          </label>
          <div className="relative">
            <Lock
              className="pointer-events-none absolute left-[15px] top-1/2 h-[18px] w-[18px] -translate-y-1/2 text-[#94a3b8]"
              aria-hidden="true"
            />
            <input
              id="login-password"
              name="password"
              type={showPassword ? 'text' : 'password'}
              autoComplete="current-password"
              required
              placeholder="Password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full rounded-[12px] border-[1.5px] border-[#e2e8f0] bg-[#f8fafc] py-[13px] pl-[46px] pr-11 text-[15px] text-[#0f172a] outline-none transition-all placeholder:text-[#94a3b8] focus:border-[#f97316] focus:bg-white focus:shadow-[0_0_0_4px_rgba(249,115,22,0.12)]"
            />
            <button
              type="button"
              onClick={() => setShowPassword((prev) => !prev)}
              aria-label={showPassword ? 'Hide password' : 'Show password'}
              className="absolute right-3 top-1/2 inline-flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-full text-[#64748b] transition-colors hover:bg-[#e2e8f0] hover:text-[#0f172a]"
            >
              {showPassword ? (
                <EyeOff className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Eye className="h-4 w-4" aria-hidden="true" />
              )}
            </button>
          </div>
        </div>

        <div className="flex items-center justify-between pt-0.5 text-[13px]">
          <label className="flex cursor-pointer items-center gap-2 text-[#475569]">
            <input
              type="checkbox"
              checked={rememberMe}
              onChange={(e) => setRememberMe(e.target.checked)}
              className="h-[15px] w-[15px] accent-[#f97316]"
            />
            <span>Remember me</span>
          </label>

          <button
            type="button"
            onClick={() => setShowResetHint((prev) => !prev)}
            className="font-medium text-[#f97316] hover:text-[#ea580c] hover:underline"
          >
            Reset password...
          </button>
        </div>

        {showResetHint && (
          <p className="rounded-[10px] border border-[#fed7aa] bg-[#fff7ed] px-3 py-2 text-xs text-[#9a3412]">
            Password resets are managed by your Workspace Administrator inside User Management.
          </p>
        )}

        <div className="flex gap-3 pt-2">
          <button
            type="submit"
            disabled={isSubmitting}
            className="inline-flex flex-1 items-center justify-center gap-2 rounded-[12px] bg-[#f97316] py-[13.5px] text-[15px] font-semibold text-white shadow-[0_4px_14px_rgba(249,115,22,0.35)] transition-all hover:-translate-y-0.5 hover:bg-[#ea580c] hover:shadow-[0_6px_18px_rgba(249,115,22,0.45)] disabled:cursor-not-allowed disabled:opacity-70"
          >
            <LogIn className="h-4 w-4" aria-hidden="true" />
            <span>{isSubmitting ? 'Signing in...' : 'Sign In'}</span>
          </button>

          <button
            type="button"
            onClick={() => navigate('/register')}
            className="inline-flex flex-1 items-center justify-center rounded-[12px] bg-[#1e293b] py-[13.5px] text-[15px] font-semibold text-white transition-all hover:-translate-y-0.5 hover:bg-[#0f172a]"
          >
            Sign Up
          </button>
        </div>
      </form>
    </AuthSplitShell>
  )
}
