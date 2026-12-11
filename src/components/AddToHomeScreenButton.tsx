"use client";

import { Loader2, Smartphone } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import type { App } from "@/data/appCatalog";
import {
  addToUpHomeScreen,
  homeScreenAppName,
  isInUpAppBrowser,
} from "@/lib/upAppHomeScreen";
import { trackOpen } from "@/lib/trackOpen";
import { cn } from "@/lib/utils";

interface AddToHomeScreenButtonProps {
  app: App;
  className?: string;
}

/**
 * "Add to home screen" — only rendered when the store runs inside the UP!
 * mobile app's browser, which asks the user to confirm before adding.
 */
export function AddToHomeScreenButton({
  app,
  className,
}: AddToHomeScreenButtonProps) {
  const [available, setAvailable] = useState(false);
  const [isAdding, setIsAdding] = useState(false);

  // Client-only: the provider is injected into the page, never on the server.
  useEffect(() => {
    setAvailable(isInUpAppBrowser());
  }, []);

  if (!available) return null;

  const name = homeScreenAppName(app.app.name);

  const handleClick = async () => {
    if (isAdding) return;
    setIsAdding(true);
    try {
      const outcome = await addToUpHomeScreen({ url: app.app.url, name });
      switch (outcome) {
        case "added":
          trackOpen(app.id);
          toast.success(`${name} is on your UP! home screen`);
          break;
        case "already_added":
          toast(`${name} is already on your UP! home screen`);
          break;
        case "declined":
          break;
        case "unsupported":
          toast("Update the UP! app to add apps to your home screen");
          break;
        default:
          toast.error("Couldn't add the app. Please try again.");
      }
    } finally {
      setIsAdding(false);
    }
  };

  return (
    <Button
      variant="ghost-outline"
      size="pill"
      className={cn(
        "h-12 w-full text-sm font-semibold text-brand-text sm:w-auto",
        className,
      )}
      onClick={(e) => {
        e.stopPropagation();
        void handleClick();
      }}
      disabled={isAdding}
      aria-label={`Add ${name} to your UP! home screen`}
    >
      {isAdding ? (
        <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
      ) : (
        <Smartphone className="h-4 w-4" aria-hidden />
      )}
      <span>Add to home screen</span>
    </Button>
  );
}
