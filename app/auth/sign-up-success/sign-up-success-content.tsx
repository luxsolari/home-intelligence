"use client"

import { useState, useEffect } from "react"
import { Card } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { CheckCircle2, Loader2, Mail } from "lucide-react"
import Link from "next/link"
import { resendConfirmationEmail } from "../sign-up/actions"

interface SignUpSuccessContentProps {
  email: string
  isLocalDev: boolean
}

export function SignUpSuccessContent({ email, isLocalDev }: SignUpSuccessContentProps) {
  const [resending, setResending] = useState(false)
  const [cooldownEndAt, setCooldownEndAt] = useState(() => Date.now() + 60 * 1000)
  const [nowTs, setNowTs] = useState(() => Date.now())
  const [resendCount, setResendCount] = useState(0)
  const [message, setMessage] = useState("")

  // Calcula el tiempo de espera con backoff exponencial (60s, 120s, 240s, 480s...)
  const getWaitTime = (count: number) => 60 * Math.pow(2, count)

  useEffect(() => {
    const interval = setInterval(() => {
      setNowTs(Date.now())
    }, 1000)

    return () => clearInterval(interval)
  }, [])

  const countdown = Math.max(0, Math.ceil((cooldownEndAt - nowTs) / 1000))
  const canResend = countdown <= 0

  const handleResend = async () => {
    if (!email) {
      setMessage("No se encontró el email. Por favor, intenta registrarte nuevamente.")
      return
    }

    setResending(true)
    setMessage("")

    const result = await resendConfirmationEmail(email)

    if (result.success) {
      setMessage("✓ Email reenviado exitosamente")
      const nextCount = resendCount + 1
      setResendCount(nextCount)
      setCooldownEndAt(Date.now() + getWaitTime(nextCount) * 1000)
      setNowTs(Date.now())
    } else {
      setMessage(`✗ Error: ${result.error || "No se pudo reenviar el email"}`)
    }

    setResending(false)
  }

  const formatTime = (seconds: number) => {
    const mins = Math.floor(seconds / 60)
    const secs = seconds % 60
    return `${mins}:${secs.toString().padStart(2, "0")}`
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-background p-4">
      <Card className="w-full max-w-md space-y-6 p-8 text-center">
        <div className="flex justify-center">
          <div className="flex h-16 w-16 items-center justify-center rounded-full bg-income/10">
            <CheckCircle2 className="h-8 w-8 text-income" />
          </div>
        </div>

        <div className="space-y-2">
          <h1 className="font-serif text-2xl font-bold">Revisa tu email</h1>
          <p className="text-sm text-muted-foreground">
            Te enviamos un link de confirmacion a{" "}
            <span className="font-medium text-foreground">{email || "tu email"}</span>. Hace click
            en el link para activar tu cuenta y poder ingresar.
          </p>
        </div>

        {/* Aviso de entorno local — solo visible en desarrollo */}
        {isLocalDev && (
          <div className="flex items-start gap-3 rounded-md border border-blue-500/40 bg-blue-500/10 p-3 text-left">
            <Mail className="mt-0.5 h-4 w-4 shrink-0 text-blue-600 dark:text-blue-400" />
            <div className="space-y-1">
              <p className="text-xs font-medium text-blue-700 dark:text-blue-300">
                Entorno local — emails en Mailpit
              </p>
              <p className="text-xs text-blue-600 dark:text-blue-400">
                Los emails no se envían a tu casilla real. Encuéntralos en el servidor local de
                prueba:
              </p>
              <a
                href="http://localhost:54324"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-block text-xs font-mono font-medium text-blue-700 underline underline-offset-2 hover:text-blue-900 dark:text-blue-300 dark:hover:text-blue-100"
              >
                http://localhost:54324
              </a>
            </div>
          </div>
        )}

        {message && (
          <div
            className={`rounded-md p-3 text-sm ${message.startsWith("✓") ? "bg-income/10 text-income" : "bg-destructive/10 text-destructive"}`}
          >
            {message}
          </div>
        )}

        <div className="space-y-3 border-t pt-4">
          {email && (
            <div className="space-y-2">
              <p className="text-xs text-muted-foreground">¿No recibiste el email?</p>
              <Button
                variant="outline"
                className="w-full"
                onClick={handleResend}
                disabled={!canResend || resending}
              >
                {resending ? (
                  <>
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    Reenviando...
                  </>
                ) : canResend ? (
                  "Reenviar email"
                ) : (
                  `Reenviar en ${formatTime(countdown)}`
                )}
              </Button>
            </div>
          )}

          <div className="space-y-2">
            <p className="text-xs text-muted-foreground">¿Ya confirmaste tu email?</p>
            <Button asChild className="w-full">
              <Link href="/auth/login">Ir al login</Link>
            </Button>
          </div>
        </div>
      </Card>
    </div>
  )
}
