import React, { useEffect, useState } from "react";
import { ackBack, ackPush } from "@/lib/tapAck";
import { View, Text, Pressable, ScrollView, Image, ActivityIndicator } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { apiFetch } from "@/lib/api";
import { gymPhotoUrls } from "@/lib/gymPhotos";

type LiveChatGym = {
  id: string;
  name: string;
  city?: string | null;
  image?: string | null;
};

export default function ChatIndexScreen() {
  const router = useRouter();
  const [gyms, setGyms] = useState<LiveChatGym[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    apiFetch("/api/gyms", { silent: true })
      .then((data: { gyms?: any[] }) => {
        if (cancelled) return;
        const rows = Array.isArray(data?.gyms) ? data.gyms : [];
        setGyms(
          rows.slice(0, 10).map((gym) => ({
            id: gym.id,
            name: gym.name || "Partner Gym",
            city: gym.city || null,
            image: gymPhotoUrls(gym)[0] || null,
          }))
        );
      })
      .catch(() => {
        if (!cancelled) setGyms([]);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: "#FFFFFF" }} edges={["top"]}>
      <View className="px-5 py-4 border-b border-gray-100 flex-row items-center justify-between">
        <Pressable onPress={() => ackBack(router)} className="p-2 -ml-2 rounded-full active:bg-gray-100">
          <Ionicons name="arrow-back" size={24} color="#111827" />
        </Pressable>
        <Text className="text-lg font-bold text-[#111827]">Messages</Text>
        <View className="w-8" />
      </View>

      <ScrollView contentContainerStyle={{ paddingVertical: 10 }}>
        <Text className="text-xs font-bold text-gray-400 uppercase tracking-wider px-5 py-2">
          Partner Gyms & Support
        </Text>
        {loading ? (
          <View className="py-16 items-center">
            <ActivityIndicator color="#1F7A3E" />
          </View>
        ) : gyms.length === 0 ? (
          <View className="px-6 py-16 items-center">
            <Ionicons name="chatbubbles-outline" size={40} color="#9CA3AF" />
            <Text className="text-sm font-semibold text-gray-600 mt-3 text-center">
              No partner gym threads available yet.
            </Text>
          </View>
        ) : (
          gyms.map((gym) => (
            <Pressable
              key={gym.id}
              onPress={() => ackPush(router, `/chat/${gym.id}` as any)}
              className="flex-row items-center px-5 py-3.5 border-b border-gray-50 active:bg-gray-50"
            >
              {gym.image ? (
                <Image
                  source={{ uri: gym.image }}
                  className="w-12 h-12 rounded-full mr-3 bg-gray-200"
                  resizeMode="cover"
                />
              ) : (
                <View className="w-12 h-12 rounded-full mr-3 bg-emerald-100 items-center justify-center">
                  <Text className="font-bold text-emerald-800 text-base">
                    {gym.name.trim().charAt(0).toUpperCase() || "Z"}
                  </Text>
                </View>
              )}
              <View className="flex-1">
                <View className="flex-row justify-between items-center">
                  <Text className="font-bold text-sm text-[#111827]">{gym.name}</Text>
                  <Text className="text-[10px] text-gray-400">{gym.city || "Partner Gym"}</Text>
                </View>
                <Text className="text-xs text-gray-500 mt-0.5" numberOfLines={1}>
                  Ask about facilities, equipment or visit times...
                </Text>
              </View>
              <Ionicons name="chevron-forward" size={16} color="#9CA3AF" className="ml-2" />
            </Pressable>
          ))
        )}
      </ScrollView>
    </SafeAreaView>
  );
}
