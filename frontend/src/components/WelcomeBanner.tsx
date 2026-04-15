"use client";

import { useUser } from "@/lib/useUser";

function getGreeting(): string {
  const hour = new Date().getHours();
  if (hour < 12) return "Good morning";
  if (hour < 17) return "Good afternoon";
  return "Good evening";
}

export default function WelcomeBanner() {
  const user = useUser();

  const today = new Date().toLocaleDateString("en-US", {
    weekday: "long",
    month: "long",
    day: "numeric",
  });

  return (
    <div className="mb-8">
      <h1 className="text-2xl font-bold text-gray-900">
        {user?.firstName
          ? `${getGreeting()}, ${user.firstName}`
          : getGreeting()}
      </h1>
      <p className="mt-1 text-sm text-gray-500">{today}</p>
    </div>
  );
}
