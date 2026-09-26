"use client";

import { useEffect } from "react";
import { toast } from "@/lib/toast";
import { getAppVersion } from "@/lib/actions/version";
import { RefreshCcw } from "lucide-react";

interface VersionCheckerProps {
  initialVersion: string;
}

export function VersionChecker({ initialVersion }: VersionCheckerProps) {
  useEffect(() => {
    // Check every 5 minutes (300,000 ms)
    const interval = setInterval(async () => {
      try {
        const currentVersion = await getAppVersion();
        if (currentVersion && currentVersion !== initialVersion) {
          toast({
            title: "Nueva versión disponible",
            variant: "info",
            description: "Hay una actualización de la aplicación lista para usar.",
            icon: <RefreshCcw className="h-4 w-4" />,
            duration: Infinity,
            action: {
              label: "Actualizar",
              onClick: () => window.location.reload(),
            },
          });
          // Clear interval to avoid multiple toasts for the same update
          clearInterval(interval);
        }
      } catch (error) {
        // Ignore errors, could be temporary network failure
        console.error("Error al verificar actualizaciones:", error);
      }
    }, 300000);

    return () => clearInterval(interval);
  }, [initialVersion]);

  return null;
}
