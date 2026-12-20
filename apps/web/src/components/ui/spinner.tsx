import { cn } from "cn"
import { Loader2 } from "lucide-react"

function Spinner({
  className,
  strokeWidth = 1.75,
  ...props
}: React.ComponentProps<"svg">) {
  return (
    <Loader2
      strokeWidth={strokeWidth}
      data-slot="spinner"
      role="status"
      aria-label="Loading"
      className={cn("size-4 animate-spin", className)}
      {...props}
    />
  )
}

export { Spinner }
