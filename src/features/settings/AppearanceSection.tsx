import { MonitorIcon, MoonIcon, SunIcon } from "lucide-react";
import { useTheme } from "next-themes";
import type { ThemeChoice } from "@/app/colorMode";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

const CHOICES: { value: ThemeChoice; label: string; icon: typeof SunIcon }[] = [
  { value: "light", label: "Light", icon: SunIcon },
  { value: "dark", label: "Dark", icon: MoonIcon },
  { value: "system", label: "System", icon: MonitorIcon },
];

/** Light, dark, or like Windows. */
export function AppearanceSection() {
  const { theme = "system", setTheme } = useTheme();
  return (
    <Card>
      <CardHeader>
        <CardTitle>Appearance</CardTitle>
        <CardDescription>
          System follows the Windows setting (Personalization → Colors).
        </CardDescription>
      </CardHeader>
      <CardContent>
        <div role="radiogroup" aria-label="Theme" className="flex gap-2">
          {CHOICES.map(({ value, label, icon: Icon }) => (
            <Button
              key={value}
              role="radio"
              aria-checked={theme === value}
              variant={theme === value ? "default" : "outline"}
              size="sm"
              onClick={() => setTheme(value)}
            >
              <Icon /> {label}
            </Button>
          ))}
        </div>
      </CardContent>
    </Card>
  );
}
