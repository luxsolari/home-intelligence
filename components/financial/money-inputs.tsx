"use client"

import * as React from "react"
import { useEffect, useEffectEvent, useMemo, useState } from "react"
import { RotateCcw, Pin, PinOff } from "lucide-react"
import { Button, Label, Input } from "@/components/ui/form-basics"
import {
  calculateEffectiveRates, currencyAmountsToDrafts, recalculateCurrencyAmounts,
  updateCurrencyAmountFromDraft, type CurrencyAmounts, type CurrencyField, type CurrencyPins,
} from "@/lib/money-utils"
import type { ExchangeRate } from "@/lib/types"

// Sanitized decimal field
export const AmountInput = React.forwardRef<HTMLInputElement, React.ComponentProps<"input">>(
  ({ onChange, ...props }, ref) => {
    const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
      const input = e.target
      const rawValue = input.value
      const cursorPos = input.selectionStart ?? rawValue.length

      // Normalise: commas → dots, strip non-numeric/dot chars, collapse extra dots.
      let cleaned = rawValue.replace(/,/g, ".").replace(/[^0-9.]/g, "")
      const parts = cleaned.split(".")
      if (parts.length > 2) {
        cleaned = parts[0] + "." + parts.slice(1).join("")
      }

      if (cleaned !== rawValue) {
        // Apply the same transforms to the substring before the cursor to find
        // where the cursor lands in the cleaned string.
        const beforeCursor = rawValue.slice(0, cursorPos).replace(/,/g, ".").replace(/[^0-9.]/g, "")
        let dotSeen = false
        const normalizedBefore = beforeCursor.replace(/\./g, () => {
          if (!dotSeen) { dotSeen = true; return "." }
          return ""
        })
        const newCursorPos = Math.min(normalizedBefore.length, cleaned.length)

        // Set cleaned DOM value before onChange so React preserves the cursor.
        input.value = cleaned
        input.setSelectionRange(newCursorPos, newCursorPos)
      }

      onChange?.(e)
    }

    return <Input type="text" inputMode="decimal" onChange={handleChange} ref={ref} {...props} />
  },
)
AmountInput.displayName = "AmountInput"

// Linked currency fields
interface MultiCurrencyAmountsProps {
  exchangeRates?: ExchangeRate[]
  initialValues?: Partial<CurrencyAmounts>
  names?: Partial<Record<CurrencyField, string>>
  visibleFields?: CurrencyField[]
  onValuesChange?: (values: CurrencyAmounts) => void
  authoritativeField?: CurrencyField
  authoritativeValue?: number
}

const LABELS: Record<CurrencyField, string> = {
  ars: "Monto ARS",
  usdOficial: "USD Oficial",
  usdCrypto: "USD Crypto",
}

export function MultiCurrencyAmounts({
  exchangeRates = [],
  initialValues = {},
  names = {},
  visibleFields = ["ars", "usdOficial", "usdCrypto"],
  onValuesChange,
  authoritativeField,
  authoritativeValue,
}: MultiCurrencyAmountsProps) {
  const initial: CurrencyAmounts = {
    ars: Number(initialValues.ars ?? 0),
    usdOficial: Number(initialValues.usdOficial ?? 0),
    usdCrypto: Number(initialValues.usdCrypto ?? 0),
  }
  const [values, setValues] = useState<CurrencyAmounts>(initial)
  const [drafts, setDrafts] = useState(() => currencyAmountsToDrafts(initial))
  const [pins, setPins] = useState<CurrencyPins>({
    ars: initial.ars > 0,
    usdOficial: initial.usdOficial > 0,
    usdCrypto: initial.usdCrypto > 0,
  })
  const [lastSource, setLastSource] = useState<CurrencyField>(
    initial.ars > 0 ? "ars" : initial.usdOficial > 0 ? "usdOficial" : "usdCrypto",
  )

  const marketRates = useMemo(() => {
    const oficial = exchangeRates.find((rate) => rate.rate_type === "usd_oficial")
    const crypto = exchangeRates.find((rate) => rate.rate_type === "usd_crypto")
    return {
      oficialBuy: Number(oficial?.buy_rate ?? 0),
      oficialSell: Number(oficial?.sell_rate ?? 0),
      cryptoBuy: Number(crypto?.buy_rate ?? 0),
      cryptoSell: Number(crypto?.sell_rate ?? 0),
    }
  }, [exchangeRates])

  const effective = calculateEffectiveRates(values)

  function updateValues(next: CurrencyAmounts) {
    setValues(next)
    setDrafts(currencyAmountsToDrafts(next))
    onValuesChange?.(next)
  }

  const authoritativeKey = [
    authoritativeField, authoritativeValue,
    marketRates.oficialBuy, marketRates.oficialSell, marketRates.cryptoBuy, marketRates.cryptoSell,
  ].join(":")
  const [previousAuthoritativeKey, setPreviousAuthoritativeKey] = useState<string | null>(null)

  // Reconcile external inputs before committing, retaining manually pinned amounts.
  if (previousAuthoritativeKey !== authoritativeKey) {
    setPreviousAuthoritativeKey(authoritativeKey)
    if (authoritativeField && authoritativeValue !== undefined) {
      const sourceValues = { ...values, [authoritativeField]: authoritativeValue }
      const next = recalculateCurrencyAmounts(authoritativeField, sourceValues, pins, marketRates)
      setLastSource(authoritativeField)
      setValues(next)
      setDrafts(currencyAmountsToDrafts(next))
    }
  }

  const notifyAuthoritativeChange = useEffectEvent(() => {
    if (authoritativeField && authoritativeValue !== undefined) onValuesChange?.(values)
  })
  useEffect(() => {
    notifyAuthoritativeChange()
  }, [authoritativeKey])

  function handleAmountChange(field: CurrencyField, raw: string) {
    const nextPins = { ...pins, [field]: true }
    const next = updateCurrencyAmountFromDraft(field, raw, values, nextPins, marketRates)
    setPins(nextPins)
    setLastSource(field)
    setValues(next.values)
    setDrafts(next.drafts)
    onValuesChange?.(next.values)
  }

  function togglePin(field: CurrencyField) {
    const nextPins = { ...pins, [field]: !pins[field] }
    setPins(nextPins)
    if (!nextPins[field]) {
      updateValues(recalculateCurrencyAmounts(lastSource, values, nextPins, marketRates))
    }
  }

  function resetMarketRates() {
    const nextPins: CurrencyPins = { ars: false, usdOficial: false, usdCrypto: false }
    setPins(nextPins)
    updateValues(recalculateCurrencyAmounts(lastSource, values, nextPins, marketRates))
  }

  return (
    <div className="space-y-3 border p-3">
      <div className="grid gap-3 sm:grid-cols-3">
        {visibleFields.map((field) => (
          <div key={field} className="space-y-1">
            <div className="flex items-center justify-between gap-2">
              <Label htmlFor={`currency-${field}`} className="text-xs text-muted-foreground">
                {LABELS[field]}
              </Label>
              <button
                type="button"
                className="text-muted-foreground transition-colors hover:text-foreground"
                onClick={() => togglePin(field)}
                title={pins[field] ? "Usar cotización automática" : "Fijar monto manual"}
              >
                {pins[field] ? <Pin className="h-3.5 w-3.5" /> : <PinOff className="h-3.5 w-3.5" />}
              </button>
            </div>
            <AmountInput
              id={`currency-${field}`}
              name={names[field]}
              value={drafts[field]}
              onChange={(event) => handleAmountChange(field, event.target.value)}
              placeholder="0.00"
              className={pins[field] ? "" : "bg-muted/40 text-muted-foreground"}
            />
          </div>
        ))}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
        <div className="flex flex-wrap gap-x-3 gap-y-1">
          {effective.oficial && <span>Ef. oficial: ${effective.oficial.toLocaleString("es-AR")} / USD</span>}
          {effective.crypto && <span>Ef. crypto: ${effective.crypto.toLocaleString("es-AR")} / USD</span>}
        </div>
        <Button type="button" variant="ghost" size="sm" className="h-7 text-xs" onClick={resetMarketRates}>
          <RotateCcw className="mr-1 h-3 w-3" />
          Restablecer cotización
        </Button>
      </div>
    </div>
  )
}
