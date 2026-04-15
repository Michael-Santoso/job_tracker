"use client";
import { useEffect, useState } from "react";
import { createClient } from "@/utils/supabase/client";

export interface UserProfile {
  name: string;
  firstName: string;
  email: string;
  avatarUrl?: string;
  initials: string;
}

export function useUser(): UserProfile | null {
  const [profile, setProfile] = useState<UserProfile | null>(null);

  useEffect(() => {
    const supabase = createClient();
    supabase.auth.getUser().then(({ data }) => {
      if (data.user) {
        const fullName: string = data.user.user_metadata?.full_name ?? "";
        const email = data.user.email ?? "";
        const firstName = fullName.split(" ")[0] || email.split("@")[0] || "";
        const initials = fullName
          ? fullName
              .split(" ")
              .map((n: string) => n[0])
              .join("")
              .slice(0, 2)
              .toUpperCase()
          : email.slice(0, 2).toUpperCase();
        setProfile({
          name: fullName || email,
          firstName,
          email,
          avatarUrl: data.user.user_metadata?.avatar_url,
          initials,
        });
      }
    });
  }, []);

  return profile;
}
