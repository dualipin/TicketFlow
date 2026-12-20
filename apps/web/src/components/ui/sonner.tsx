"use client"

import { Toaster as Sonner, type ToasterProps } from "sonner"
import { useTheme } from "@/lib/theme-context"
import {
  CheckCircle2,
  Info,
  AlertTriangle,
  XCircle,
  Loader2,
} from "lucide-react"

const Toaster = ({ ...props }: ToasterProps) => {
  const { resolvedTheme } = useTheme()

  return (
    <Sonner
      theme={resolvedTheme}
      className="toaster group"
      icons={{
        success: <CheckCircle2 strokeWidth={1.75} className="size-4" />,
        info: <Info strokeWidth={1.75} className="size-4" />,
        warning: <AlertTriangle strokeWidth={1.75} className="size-4" />,
        error: <XCircle strokeWidth={1.75} className="size-4" />,
        loading: <Loader2 strokeWidth={1.75} className="size-4 animate-spin" />,
      }}
      style={
        {
          "--normal-bg": "var(--popover)",
          "--normal-text": "var(--popover-foreground)",
          "--normal-border": "var(--border)",
          "--border-radius": "var(--radius)",
        } as React.CSSProperties
      }
      toastOptions={{
        classNames: {
          toast:
            "cn-toast bg-popover! backdrop-blur-xl! border! border-border! text-popover-foreground! shadow-none!",
        },
      }}
      {...props}
    />
  )
}

export { Toaster }
