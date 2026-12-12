import { useState, type FormEvent } from 'react'
import { Eye, EyeOff, Lock, Mail, User, UserPlus } from 'lucide-react'
import { Navigate, useNavigate } from 'react-router-dom'
import { AuthSplitShell } from '../components/auth/AuthSplitShell'
import { ErrorState } from '../components/ui'
import { useAuth } from '../context/useAuth'
import { toUserErrorMessage } from '../services/apiClient'

const INPUT_CLASS =
  'w-full rounded-[12px] border-[1.5px] border-[#e2e8f0] bg-[#f8fafc] py-[11px] pl-[42px] pr-4 text-[14px] text-[#0f172a] outline-none transition-all placeholder:text-[#94a3b8] focus:border-[#f97316] focus:bg-white focus:shadow-[0_0_0_4px_rgba(249,115,22,0.12)]'

export function RegisterPage() {
  const { status, register } = useAuth()
  const navigate = useNavigate()

  const [fullName, setFullName] = useState('')
  const [username, setUsername] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [validationError, setValidationError] = useState<string | null>(null)
  const [submitError, setSubmitError] = useState<string | null>(null)
  const [isSubmitting, setIsSubmitting] = useState(false)

  if (status === 'authenticated') {
    return <Navigate to="/overview" replace />
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setSubmitError(null)

    const cleanName = fullName.trim()
    const cleanUsername = username.trim()
    const cleanEmail = email.trim().toLowerCase()

    if (cleanName.length < 2) {
      setValidationError('Full name must be at least 2 characters.')
      return
    }
    if (!/^[A-Za-z0-9_.-]{3,40}$/.test(cleanUsername)) {
      setValidationError('Username must be 3-40 characters (letters, numbers, ., _, -).')
      return
    }
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(cleanEmail)) {
      setValidationError('Enter a valid email address.')
      return
    }
    if (password.length < 8 || !/[A-Za-z]/.test(password) || !/[0-9]/.test(password)) {
      setValidationError('Password must be at least 8 characters and include letters and numbers.')
      return
    }
    if (password !== confirmPassword) {
      setValidationError('Password and confirmation do not match.')
      return
    }

    setValidationError(null)
    setIsSubmitting(true)
    try {
      await register({
        full_name: cleanName,
        username: cleanUsername,
        email: cleanEmail,
        password,
      })
      navigate('/overview', { replace: true })
    } catch (err) {
      setSubmitError(toUserErrorMessage(err, 'Account registration failed.'))
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <AuthSplitShell>
      <div className="mb-4">
        <h2 className="text-[26px] font-bold tracking-tight text-[#0f172a]">Sign Up</h2>
        <p className="mt-1 text-[13.5px] text-[#64748b]">
          Create your AI Bridge X Viewer account...
        </p>
      </div>

      {(validationError || submitError) && (
        <div className="mb-3.5">
          <ErrorState
            compact
            title="Registration Validation"
            message={validationError || submitError || 'Check registration fields.'}
          />
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-3" noValidate>
        <div>
          <label
            htmlFor="reg-full-name"
            className="mb-1 block text-[12.5px] font-medium text-[#475569]"
          >
            Full Name
          </label>
          <div className="relative">
            <User
              className="pointer-events-none absolute left-[14px] top-1/2 h-[17px] w-[17px] -translate-y-1/2 text-[#94a3b8]"
              aria-hidden="true"
            />
            <input
              id="reg-full-name"
              name="fullName"
              type="text"
              autoComplete="name"
              required
              placeholder="e.g. Ananya Sharma"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              className={INPUT_CLASS}
            />
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label
              htmlFor="reg-username"
              className="mb-1 block text-[12.5px] font-medium text-[#475569]"
            >
              Username
            </label>
            <div className="relative">
              <User
                className="pointer-events-none absolute left-[14px] top-1/2 h-[17px] w-[17px] -translate-y-1/2 text-[#94a3b8]"
                aria-hidden="true"
              />
              <input
                id="reg-username"
                name="username"
                type="text"
                autoComplete="username"
                required
                placeholder="a.sharma"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                className={INPUT_CLASS}
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="reg-email"
              className="mb-1 block text-[12.5px] font-medium text-[#475569]"
            >
              Email Address
            </label>
            <div className="relative">
              <Mail
                className="pointer-events-none absolute left-[14px] top-1/2 h-[17px] w-[17px] -translate-y-1/2 text-[#94a3b8]"
                aria-hidden="true"
              />
              <input
                id="reg-email"
                name="email"
                type="email"
                autoComplete="email"
                required
                placeholder="ananya@company.org"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className={INPUT_CLASS}
              />
            </div>
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label
              htmlFor="reg-password"
              className="mb-1 block text-[12.5px] font-medium text-[#475569]"
            >
              Password
            </label>
            <div className="relative">
              <Lock
                className="pointer-events-none absolute left-[14px] top-1/2 h-[17px] w-[17px] -translate-y-1/2 text-[#94a3b8]"
                aria-hidden="true"
              />
              <input
                id="reg-password"
                name="password"
                type={showPassword ? 'text' : 'password'}
                autoComplete="new-password"
                required
                placeholder="8+ chars (letters + digits)"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className={`${INPUT_CLASS} pr-10`}
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                className="absolute right-2.5 top-1/2 inline-flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-full text-[#64748b] transition-colors hover:bg-[#e2e8f0] hover:text-[#0f172a]"
              >
                {showPassword ? (
                  <EyeOff className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <Eye className="h-4 w-4" aria-hidden="true" />
                )}
              </button>
            </div>
          </div>

          <div>
            <label
              htmlFor="reg-confirm-password"
              className="mb-1 block text-[12.5px] font-medium text-[#475569]"
            >
              Confirm Password
            </label>
            <div className="relative">
              <Lock
                className="pointer-events-none absolute left-[14px] top-1/2 h-[17px] w-[17px] -translate-y-1/2 text-[#94a3b8]"
                aria-hidden="true"
              />
              <input
                id="reg-confirm-password"
                name="confirmPassword"
                type={showPassword ? 'text' : 'password'}
                autoComplete="new-password"
                required
                placeholder="Re-enter password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                className={INPUT_CLASS}
              />
            </div>
          </div>
        </div>

        <p className="pt-0.5 text-[11.5px] text-[#64748b]">
          Self-registered accounts receive Viewer access; Argon2id hashes protect all passwords.
        </p>

        <div className="flex gap-3 pt-1.5">
          <button
            type="submit"
            disabled={isSubmitting}
            className="inline-flex flex-1 items-center justify-center gap-2 rounded-[12px] bg-[#f97316] py-[13px] text-[15px] font-semibold text-white shadow-[0_4px_14px_rgba(249,115,22,0.35)] transition-all hover:-translate-y-0.5 hover:bg-[#ea580c] hover:shadow-[0_6px_18px_rgba(249,115,22,0.45)] disabled:cursor-not-allowed disabled:opacity-70"
          >
            <UserPlus className="h-4 w-4" aria-hidden="true" />
            <span>{isSubmitting ? 'Creating Account...' : 'Sign Up'}</span>
          </button>

          <button
            type="button"
            onClick={() => navigate('/login')}
            className="inline-flex flex-1 items-center justify-center rounded-[12px] bg-[#1e293b] py-[13px] text-[15px] font-semibold text-white transition-all hover:-translate-y-0.5 hover:bg-[#0f172a]"
          >
            Sign In
          </button>
        </div>
      </form>
    </AuthSplitShell>
  )
}
