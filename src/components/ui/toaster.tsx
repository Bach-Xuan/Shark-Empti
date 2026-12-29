"use client"

import { useOptionalAppPreferences } from "@/components/app-preferences"
import { common } from "@/lib/i18n/common"
import {
  Toast,
  ToastClose,
  ToastDescription,
  ToastProvider,
  ToastTitle,
  ToastViewport,
} from "@/components/ui/toast"
import { useToast } from "@/hooks/use-toast"

export function Toaster() {
  const { toasts } = useToast()
  const labels = common[useOptionalAppPreferences()?.lang ?? "en"]

  return (
    <ToastProvider label={labels.notification}>
      {toasts.map(function ({ id, title, description, action, ...props }) {
        return (
          <Toast key={id} {...props}>
            <div className="grid gap-1">
              {title && <ToastTitle>{title}</ToastTitle>}
              {description && (
                <ToastDescription>{description}</ToastDescription>
              )}
            </div>
            {action}
            <ToastClose aria-label={labels.closeNotification} />
          </Toast>
        )
      })}
      <ToastViewport label={labels.notificationRegion} />
    </ToastProvider>
  )
}
