import React, { useEffect, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Mail, ShieldCheck } from 'lucide-react';
import { useLanguage } from '@/contexts/LanguageContext';
import { useAuth } from '@/contexts/AuthContext';
import { supabase } from '@/integrations/supabase/client';
import { isAuthFlowType, type AuthFlowType } from '@/lib/auth-flow';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import FawzLogo from '@/components/FawzLogo';
import LanguageSwitcher from '@/components/LanguageSwitcher';

const GENERIC_ERROR_AR = 'تعذر التحقق من الرمز. تأكد من البيانات أو اطلب رسالة جديدة.'
const GENERIC_ERROR_EN = 'We couldn’t verify the code. Check your details or request a new email.'

const destinationFor = (type: AuthFlowType) => {
  if (type === 'recovery') return '/reset-password'
  if (type === 'magiclink') return '/home'
  return '/set-password'
}

const isValidEmail = (value: string) =>
  /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)

const EmailOtpPage: React.FC = () => {
  const { t, dir } = useLanguage()
  const { beginAuthEntry } = useAuth()
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const rawType = searchParams.get('type')
  const flowType = isAuthFlowType(rawType) ? rawType : null
  const [email, setEmail] = useState('')
  const [code, setCode] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const submissionPendingRef = useRef(false)
  const authEntryRef = useRef<ReturnType<typeof beginAuthEntry> | null>(null)

  useEffect(() => () => {
    authEntryRef.current?.cancel()
    authEntryRef.current = null
  }, [])

  const failGenerically = () => {
    setCode('')
    setErrorMessage(t(GENERIC_ERROR_AR, GENERIC_ERROR_EN))
  }

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault()
    if (submissionPendingRef.current) return

    const normalizedEmail = email.trim()
    if (!flowType || !isValidEmail(normalizedEmail) || !/^\d{6}$/.test(code)) {
      failGenerically()
      return
    }

    submissionPendingRef.current = true
    setSubmitting(true)
    setErrorMessage(null)

    const entry = beginAuthEntry()
    authEntryRef.current = entry
    try {
      const { data, error } = await supabase.auth.verifyOtp({
        email: normalizedEmail,
        token: code,
        type: flowType,
      })

      if (!error && data.session && entry.complete(data.session)) {
        if (authEntryRef.current === entry) authEntryRef.current = null
        setCode('')
        navigate(destinationFor(flowType), { replace: true })
        return
      }
    } catch {
      // Network and client exceptions intentionally share the same generic UI.
    }

    entry.cancel()
    if (authEntryRef.current === entry) authEntryRef.current = null
    submissionPendingRef.current = false
    setSubmitting(false)
    failGenerically()
  }

  return (
    <div className="min-h-screen flex flex-col px-6 py-10" dir={dir}>
      <div className="absolute top-4 right-4"><LanguageSwitcher variant="light" /></div>
      <div className="flex-1 flex flex-col items-center justify-center w-full max-w-sm mx-auto">
        <FawzLogo variant="light" className="h-12 w-auto mb-3" />
        <ShieldCheck className="w-8 h-8 text-primary-foreground/80 mb-3" aria-hidden="true" />
        <h1 className="text-xl font-black text-primary-foreground">
          {t('أدخل رمز البريد', 'Enter your email code')}
        </h1>
        <p className="text-primary-foreground/60 text-sm mt-2 text-center">
          {t('أدخل بريدك والرمز المكوّن من ستة أرقام الموجود في الرسالة.', 'Enter your email and the six-digit code from the message.')}
        </p>

        <form onSubmit={handleSubmit} noValidate className="space-y-4 w-full mt-8">
          <div className="relative">
            <Label htmlFor="verify-email" className="sr-only">{t('البريد الإلكتروني', 'Email')}</Label>
            <Mail className="absolute left-3 top-3 w-4 h-4 text-muted-foreground" aria-hidden="true" />
            <Input
              id="verify-email"
              name="email"
              autoComplete="email"
              type="email"
              placeholder={t('البريد الإلكتروني', 'Email')}
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              className="pl-10 bg-primary-foreground/10 border-primary-foreground/20 text-primary-foreground placeholder:text-primary-foreground/40"
            />
          </div>
          <div>
            <Label htmlFor="verify-code" className="sr-only">{t('الرمز المكوّن من ستة أرقام', 'Six-digit code')}</Label>
            <Input
              id="verify-code"
              name="code"
              autoComplete="one-time-code"
              inputMode="numeric"
              type="text"
              maxLength={6}
              placeholder={t('رمز من 6 أرقام', 'Six-digit code')}
              value={code}
              onChange={(event) => setCode(event.target.value)}
              className="bg-primary-foreground/10 border-primary-foreground/20 text-primary-foreground placeholder:text-primary-foreground/40 text-center tracking-[0.35em]"
            />
          </div>
          {errorMessage && (
            <p role="alert" className="text-sm text-destructive-foreground bg-destructive/20 rounded-lg p-3 text-center">
              {errorMessage}
            </p>
          )}
          <Button type="submit" disabled={submitting} className="w-full bg-primary text-primary-foreground font-bold h-12">
            {submitting ? t('جارٍ التحقق...', 'Verifying...') : t('تحقق من الرمز', 'Verify code')}
          </Button>
        </form>
      </div>
    </div>
  )
}

export default EmailOtpPage
