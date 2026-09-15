import { cn } from "@/lib/utils"

interface HomeIntelligenceMarkProps {
  className?: string
}

export function HomeIntelligenceMark({ className }: HomeIntelligenceMarkProps) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 96 96"
      className={cn("text-foreground", className)}
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
    >
      <rect x="1" y="1" width="94" height="94" className="stroke-current" strokeWidth="2" />
      <path d="M8 48H88M48 8V88" className="stroke-muted-foreground/35" strokeWidth="1" />
      <path d="M22 20V76M22 48H50M50 20V76" className="stroke-current" strokeWidth="6" />
      <path d="M66 20H82M74 20V76M66 76H82" className="stroke-primary" strokeWidth="6" />
      <rect x="82" y="8" width="6" height="6" className="fill-primary" />
    </svg>
  )
}
