import React, { useEffect, useRef, useState } from 'react';
import { View, Text, ScrollView, Pressable, StyleSheet, Dimensions, Alert } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons, Feather } from '@expo/vector-icons';
import { useFocusEffect, useRouter } from 'expo-router';
import { ackBack, ackPush, ackRoute } from '@/lib/tapAck';
import { useUserStore } from '@/store/useUserStore';
import { useCreditsStore } from '@/store/useCreditsStore';
import { useBookingStore } from '@/store/useBookingStore';
import { useAuthStore } from '@/store/useAuthStore';
import { useGuestStore } from '@/store/useGuestStore';
import { promptGuestAccount } from '@/lib/guestAccount';

const { width } = Dimensions.get('window');

export default function JourneyScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const journeyScrollRef = useRef<ScrollView>(null);
  const { token, isSignedIn } = useAuthStore();
  const isGuest = useGuestStore((state) => state.isGuest);
  const endGuestSession = useGuestStore((state) => state.endGuestSession);

  const { totalWorkouts, currentMonth, totalMonths, streak, identityStage } = useUserStore();
  const { membershipInfo } = useCreditsStore();
  const { bookingStatus, bookedGymName, bookedTime, pastBookings } = useBookingStore();
  const [openingNext, setOpeningNext] = useState(false);
  const [openingHistory, setOpeningHistory] = useState(false);
  const [openingBrowse, setOpeningBrowse] = useState(false);
  const openingLock = useRef(false);

  useFocusEffect(
    React.useCallback(() => {
      openingLock.current = false;
      setOpeningNext(false);
      setOpeningHistory(false);
      setOpeningBrowse(false);
    }, [])
  );

  // Refresh live progress from backend on mount
  useEffect(() => {
    if (isSignedIn && token) {
      useUserStore.getState().fetchProfile(token);
      useCreditsStore.getState().fetchWallet(token);
      useBookingStore.getState().fetchBookings(token);
    }
  }, [isSignedIn, token]);

  const hasActiveMembership = Boolean(
    membershipInfo &&
      !membershipInfo.isExpired &&
      (membershipInfo.status === "ACTIVE" || membershipInfo.status === "Active")
  );
  const planTypeRaw = String(membershipInfo?.planType || "").toUpperCase();
  const isTrialPass = Boolean(
    membershipInfo?.isTrialPass ||
      planTypeRaw === "DAY" ||
      planTypeRaw === "WEEKLY" ||
      planTypeRaw === "DAY_PASS" ||
      planTypeRaw === "WEEKLY_PASS"
  );
  const cycleMonth = hasActiveMembership && !isTrialPass
    ? (typeof membershipInfo?.cycleNumber === "number" ? membershipInfo.cycleNumber : 0)
    : 0;
  const cycleTotalMonths = membershipInfo?.maxCycles ?? totalMonths ?? 12;

  useEffect(() => {
    if (cycleMonth > 2) {
      const timer = setTimeout(() => {
        const targetX = Math.max(0, (cycleMonth - 2) * 82);
        journeyScrollRef.current?.scrollTo({ x: targetX, animated: true });
      }, 300);
      return () => clearTimeout(timer);
    }
  }, [cycleMonth]);

  const visitsGoal = hasActiveMembership ? (membershipInfo?.mandatoryVisits ?? 0) : 0;
  const userVisitsRemaining = useUserStore((s) => s.visitsRemaining);
  const remainingVisitsCount = !hasActiveMembership
    ? 0
    : typeof userVisitsRemaining === "number" && userVisitsRemaining <= visitsGoal
      ? Math.max(0, userVisitsRemaining)
      : (typeof membershipInfo?.mandatoryVisitsRemaining === "number"
          ? Math.max(0, membershipInfo.mandatoryVisitsRemaining)
          : Math.max(0, visitsGoal - (membershipInfo?.completedVisits ?? 0)));

  const visitsCompleted = hasActiveMembership
    ? Math.max(0, visitsGoal - remainingVisitsCount)
    : 0;
  const visitsRemaining = hasActiveMembership ? remainingVisitsCount : 0;

  const monthName = new Date().toLocaleString('default', { month: 'long' });

  if (isGuest) {
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: '#FFFFFF' }} edges={['top']}>
        <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 20, paddingTop: 14, paddingBottom: 14, borderBottomWidth: 1, borderBottomColor: '#F3F4F6' }}>
          <Pressable
            onPress={() => ackBack(router, "/(tabs)")}
            style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: '#F3F4F6', alignItems: 'center', justifyContent: 'center', marginRight: 12 }}
          >
            <Ionicons name="arrow-back" size={20} color="#111827" />
          </Pressable>
          <View style={{ flex: 1 }}>
            <Text style={{ fontSize: 24, fontWeight: '800', color: '#111827' }}>My Journey</Text>
            <Text style={{ fontSize: 12, fontWeight: '500', color: '#6B7280', marginTop: 1 }}>Starts with a membership</Text>
          </View>
        </View>
        <ScrollView contentContainerStyle={{ padding: 20, paddingBottom: 40 }}>
          <View style={{ backgroundColor: '#F9FCF8', borderRadius: 24, padding: 20, borderWidth: 1, borderColor: '#F0F5EE', marginBottom: 16 }}>
            <Ionicons name="lock-closed" size={22} color="#1F7A3E" />
            <Text style={{ fontSize: 20, fontWeight: '800', color: '#111827', marginTop: 12 }}>Your journey is locked</Text>
            <Text style={{ fontSize: 14, color: '#4B5563', marginTop: 8, lineHeight: 21 }}>
              Month progress, visit streaks, and the next milestone appear after you create an account and activate a membership. Guest mode can still open gym profiles and prices.
            </Text>
          </View>
          <Pressable
            disabled={openingBrowse}
            onPress={() => {
              if (openingLock.current) return;
              const started = ackRoute("Opening…", () => router.push("/partner-gyms?city=Udaipur" as any), () => {
                openingLock.current = false;
                setOpeningBrowse(false);
              });
              if (!started) return;
              openingLock.current = true;
              setOpeningBrowse(true);
            }}
            style={{ backgroundColor: '#1F7A3E', borderRadius: 16, paddingVertical: 14, alignItems: 'center', marginBottom: 10, opacity: openingBrowse ? 0.8 : 1 }}
          >
            <Text style={{ color: 'white', fontWeight: '700' }}>{openingBrowse ? "Opening..." : "Browse Udaipur gyms"}</Text>
          </Pressable>
          <Pressable
            onPress={() => promptGuestAccount(router, endGuestSession, "Create an account to start your fitness journey and track visits.")}
            style={{ backgroundColor: '#F3F4F6', borderRadius: 16, paddingVertical: 14, alignItems: 'center' }}
          >
            <Text style={{ color: '#111827', fontWeight: '700' }}>Create Account</Text>
          </Pressable>
        </ScrollView>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: '#FFFFFF' }} edges={['top']}>
      {/* Standard Header with Back Button */}
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 20, paddingTop: 14, paddingBottom: 14, borderBottomWidth: 1, borderBottomColor: '#F3F4F6' }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', flex: 1 }}>
          <Pressable 
            onPress={() => ackBack(router, "/(tabs)")} 
            style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: '#F3F4F6', alignItems: 'center', justifyContent: 'center', marginRight: 12 }}
            hitSlop={8}
          >
            <Ionicons name="arrow-back" size={20} color="#111827" />
          </Pressable>
          <View style={{ flex: 1 }}>
            <Text style={{ fontSize: 24, fontWeight: '800', color: '#111827', letterSpacing: -0.5 }}>My Journey</Text>
            <Text style={{ fontSize: 12, fontWeight: '500', color: '#6B7280', marginTop: 1 }}>Consistency • Progress • Habit</Text>
          </View>
        </View>

        <Pressable onPress={() => ackPush(router, "/notifications")} style={{ width: 40, height: 40, justifyContent: 'center', alignItems: 'flex-end', position: 'relative' }}>
          <Ionicons name="notifications-outline" size={22} color="#111827" />
          <View style={{ position: 'absolute', top: 8, right: 4, width: 7, height: 7, borderRadius: 4, backgroundColor: '#EF4444', borderWidth: 1.5, borderColor: '#FFFFFF' }} />
        </Pressable>
      </View>

      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 100 }}>
        <View style={{ paddingHorizontal: 16, paddingTop: 16 }}>
          
          {/* Hero Card */}
          <View style={{ backgroundColor: '#F9FCF8', borderRadius: 24, padding: 20, marginBottom: 16, borderWidth: 1, borderColor: '#F0F5EE' }}>
            <View style={{ alignItems: 'center', paddingVertical: 10 }}>
              <Text style={{ fontSize: 13, fontWeight: '800', color: '#4C9A2A', marginBottom: 8, textTransform: 'uppercase', letterSpacing: 1.2 }}>Month {cycleMonth} of {cycleTotalMonths}</Text>
              
              <View style={{ flexDirection: 'row', alignItems: 'baseline', marginBottom: 2 }}>
                <Text style={{ fontSize: 48, fontWeight: '900', color: '#111827' }}>{visitsCompleted}</Text>
                <Text style={{ fontSize: 20, fontWeight: '700', color: '#9CA3AF' }}> / {visitsGoal}</Text>
              </View>
              <Text style={{ fontSize: 14, color: '#4B5563', marginBottom: 20, fontWeight: '500' }}>Visits completed this month</Text>
              
              <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap', justifyContent: 'center' }}>
                {[...Array(Math.max(visitsGoal, 1))].map((_, i) => (
                  <View key={i} style={{ width: 22, height: 12, borderRadius: 6, backgroundColor: i < visitsCompleted ? '#4C9A2A' : '#E5E7EB' }} />
                ))}
              </View>
            </View>

            <View style={{ height: 1, backgroundColor: '#E5E7EB', opacity: 0.5, marginVertical: 16 }} />
            
            <View style={{ flexDirection: 'row', alignItems: 'center' }}>
              <View style={{ width: 28, height: 28, borderRadius: 8, backgroundColor: 'white', borderWidth: 1, borderColor: '#E5E7EB', justifyContent: 'center', alignItems: 'center', marginRight: 12 }}>
                <Ionicons name="calendar-outline" size={16} color="#4C9A2A" />
              </View>
              <Text style={{ fontSize: 12, color: '#4B5563', flex: 1, lineHeight: 18 }}>
                {!hasActiveMembership
                  ? "Activate a plan to start your monthly visit commitment."
                  : isTrialPass
                    ? visitsRemaining > 0
                      ? `${visitsRemaining} pass visit${visitsRemaining === 1 ? "" : "s"} remaining. Choose a monthly plan anytime to start Month 1.`
                      : "Pass visits used. Choose your next gym or start a monthly plan."
                    : visitsRemaining > 0 
                      ? `${visitsRemaining} visits remaining to complete your ${monthName} commitment` 
                      : `Monthly commitment completed! Great work on building your fitness habit.`}
              </Text>
            </View>
          </View>

          {/* Next Visit Card */}
          <View style={{ backgroundColor: '#FFFFFF', borderRadius: 20, padding: 16, marginBottom: 16, borderWidth: 1, borderColor: '#F3F4F6', flexDirection: 'row', alignItems: 'center', shadowColor: '#000', shadowOffset: { width: 0, height: 1 }, shadowOpacity: 0.05, shadowRadius: 3, elevation: 1 }}>
            <View style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: '#F0FDF4', justifyContent: 'center', alignItems: 'center', marginRight: 12 }}>
              <Ionicons name="calendar-outline" size={20} color="#4C9A2A" />
              <View style={{ position: 'absolute', bottom: 10, right: 10, backgroundColor: 'white', borderRadius: 6 }}>
                <Ionicons name="checkmark-circle" size={12} color="#4C9A2A" />
              </View>
            </View>
            <View style={{ flex: 1 }}>
              <Text style={{ fontSize: 14, fontWeight: '700', color: '#111827', marginBottom: 2 }}>
                {bookingStatus === "Booked" ? "Upcoming Workout" : "Next Visit"}
              </Text>
              <Text style={{ fontSize: 12, color: '#4B5563', marginBottom: 2 }}>
                {bookingStatus === "Booked" ? (bookedTime || "Today") : "No active booking"}
              </Text>
              <Text style={{ fontSize: 11, color: '#9CA3AF' }}>
                {bookingStatus === "Booked" ? (bookedGymName || "Partner Gym") : "Choose a gym to workout"}
              </Text>
            </View>
            <Pressable
              disabled={openingNext}
              onPress={() => {
                if (openingLock.current) return;
                const path = bookingStatus === "Booked" ? "/booking-pass" : "/partner-gyms";
                const started = ackRoute("Opening…", () => router.push(path as never), () => {
                  openingLock.current = false;
                  setOpeningNext(false);
                });
                if (!started) return;
                openingLock.current = true;
                setOpeningNext(true);
              }}
              style={{ backgroundColor: '#4C9A2A', paddingHorizontal: 14, paddingVertical: 10, borderRadius: 10, flexDirection: 'row', alignItems: 'center', opacity: openingNext ? 0.8 : 1 }}
            >
              <Text style={{ color: 'white', fontSize: 12, fontWeight: '700', marginRight: 4 }}>
                {openingNext ? "OPENING..." : bookingStatus === "Booked" ? "VIEW PASS" : "BOOK VISIT"}
              </Text>
              <Ionicons name="arrow-forward" size={14} color="white" />
            </Pressable>
          </View>

          {/* ZonoFit Score Expanded Card (Locked / Coming Soon) */}
          <Pressable 
            onPress={() => {
              Alert.alert(
                "ZonoFit Score • Coming Soon",
                "The ZonoFit Score habit engine is currently in development for Phase 2. Continue visiting your gym to build your consistency streak!"
              );
            }}
            style={{ 
              backgroundColor: '#FFFFFF', 
              borderRadius: 20, 
              padding: 20, 
              marginBottom: 16, 
              borderWidth: 1, 
              borderColor: '#F3F4F6', 
              shadowColor: '#000', 
              shadowOffset: { width: 0, height: 1 }, 
              shadowOpacity: 0.05, 
              shadowRadius: 3, 
              elevation: 1,
              position: 'relative',
              overflow: 'hidden'
            }}
          >
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <Text style={{ fontSize: 16, fontWeight: '700', color: '#111827' }}>ZonoFit Score</Text>
              </View>
              <View style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: '#F3F4F6', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 12 }}>
                <Ionicons name="lock-closed" size={11} color="#6B7280" style={{ marginRight: 3 }} />
                <Text style={{ fontSize: 11, fontWeight: '700', color: '#6B7280' }}>Locked</Text>
              </View>
            </View>
            
            {(() => {
              const cScore = visitsGoal > 0 ? Math.min(40, Math.round((visitsCompleted / visitsGoal) * 40)) : 0;
              const dScore = Math.min(35, Math.round((Math.min(streak, 15) / 15) * 35));
              const aScore = Math.min(25, Math.round((Math.min(visitsCompleted, 10) / 10) * 25));
              const tScore = cScore + dScore + aScore;
              return (
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                  <View style={{ flex: 1 }}>
                    <View style={{ flexDirection: 'row', alignItems: 'baseline', marginBottom: 4 }}>
                      <Text style={{ fontSize: 32, fontWeight: '800', color: '#111827' }}>{tScore}</Text>
                      <Text style={{ fontSize: 14, fontWeight: '700', color: '#6B7280' }}> / 100</Text>
                    </View>
                    <Text style={{ fontSize: 12, fontWeight: '600', color: tScore > 0 ? '#4C9A2A' : '#6B7280' }}>
                      {tScore > 60 ? 'Consistent habit' : tScore > 20 ? 'Building momentum' : 'Start your first workout'}
                    </Text>
                  </View>
                  
                  <View style={{ flexDirection: 'row', flex: 2, justifyContent: 'space-around' }}>
                    {/* Commitment */}
                    <View style={{ alignItems: 'center' }}>
                      <View style={{ width: 24, height: 24, borderRadius: 12, backgroundColor: '#F0FDF4', justifyContent: 'center', alignItems: 'center', marginBottom: 6 }}>
                        <Feather name="target" size={12} color="#4C9A2A" />
                      </View>
                      <Text style={{ fontSize: 10, color: '#4B5563', marginBottom: 2 }}>Visits</Text>
                      <Text style={{ fontSize: 12, fontWeight: '700', color: '#111827', marginBottom: 6 }}>{cScore} / 40</Text>
                      <View style={{ width: 30, height: 4, borderRadius: 2, backgroundColor: '#4C9A2A' }} />
                    </View>
                    {/* Discipline */}
                    <View style={{ alignItems: 'center' }}>
                      <View style={{ width: 24, height: 24, borderRadius: 12, backgroundColor: '#EFF6FF', justifyContent: 'center', alignItems: 'center', marginBottom: 6 }}>
                        <Ionicons name="flame-outline" size={12} color="#3B82F6" />
                      </View>
                      <Text style={{ fontSize: 10, color: '#4B5563', marginBottom: 2 }}>Streak</Text>
                      <Text style={{ fontSize: 12, fontWeight: '700', color: '#111827', marginBottom: 6 }}>{dScore} / 35</Text>
                      <View style={{ width: 30, height: 4, borderRadius: 2, backgroundColor: '#3B82F6' }} />
                    </View>
                    {/* Activity */}
                    <View style={{ alignItems: 'center' }}>
                      <View style={{ width: 24, height: 24, borderRadius: 12, backgroundColor: '#FFFBEB', justifyContent: 'center', alignItems: 'center', marginBottom: 6 }}>
                        <Ionicons name="flash-outline" size={12} color="#F59E0B" />
                      </View>
                      <Text style={{ fontSize: 10, color: '#4B5563', marginBottom: 2 }}>Activity</Text>
                      <Text style={{ fontSize: 12, fontWeight: '700', color: '#111827', marginBottom: 6 }}>{aScore} / 25</Text>
                      <View style={{ width: 30, height: 4, borderRadius: 2, backgroundColor: '#F59E0B' }} />
                    </View>
                  </View>
                </View>
              );
            })()}

            {/* Glassmorphism lock overlay */}
            <View 
              pointerEvents="none"
              style={{
                position: 'absolute',
                top: 0,
                left: 0,
                right: 0,
                bottom: 0,
                backgroundColor: 'rgba(255, 255, 255, 0.55)',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <View 
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  backgroundColor: 'rgba(17, 24, 39, 0.82)',
                  paddingHorizontal: 12,
                  paddingVertical: 6,
                  borderRadius: 16,
                  gap: 5,
                  shadowColor: '#000',
                  shadowOffset: { width: 0, height: 2 },
                  shadowOpacity: 0.15,
                  shadowRadius: 4,
                  elevation: 3,
                }}
              >
                <Ionicons name="lock-closed" size={12} color="#FFFFFF" />
                <Text style={{ color: '#FFFFFF', fontSize: 11, fontWeight: '700', letterSpacing: 0.3 }}>
                  Coming Soon
                </Text>
              </View>
            </View>
          </Pressable>

          {/* Next Milestone Card */}
          <View style={{ backgroundColor: '#FFFFFF', borderRadius: 20, padding: 16, marginBottom: 16, borderWidth: 1, borderColor: '#F3F4F6', flexDirection: 'row', alignItems: 'center', shadowColor: '#000', shadowOffset: { width: 0, height: 1 }, shadowOpacity: 0.05, shadowRadius: 3, elevation: 1 }}>
            <View style={{ width: 48, height: 48, borderRadius: 16, backgroundColor: '#EFF6FF', justifyContent: 'center', alignItems: 'center', marginRight: 14 }}>
              <Ionicons name="trophy" size={26} color="#2563EB" />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={{ fontSize: 14, fontWeight: '700', color: '#111827', marginBottom: 4 }}>Next Milestone</Text>
              <Text style={{ fontSize: 12, color: '#4B5563', lineHeight: 16 }}>
                {visitsRemaining > 0 
                  ? `${visitsRemaining} visits to complete Month ${cycleMonth} commitment`
                  : `Month ${cycleMonth} commitment completed!`}
              </Text>
            </View>
            <View style={{ width: 56, height: 56, borderRadius: 28, borderWidth: 1, borderColor: '#E5E7EB', justifyContent: 'center', alignItems: 'center', backgroundColor: '#F9FAFB' }}>
              <Text style={{ fontSize: 18, fontWeight: '800', color: '#111827' }}>{visitsRemaining}</Text>
              <Text style={{ fontSize: 9, color: '#6B7280' }}>remaining</Text>
            </View>
          </View>

          {/* Your Journey Path */}
          <View style={{ backgroundColor: '#FFFFFF', borderRadius: 20, padding: 20, marginBottom: 16, borderWidth: 1, borderColor: '#F3F4F6', shadowColor: '#000', shadowOffset: { width: 0, height: 1 }, shadowOpacity: 0.05, shadowRadius: 3, elevation: 1 }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
              <Text style={{ fontSize: 16, fontWeight: '700', color: '#111827' }}>Your 12-Month Journey Path</Text>
              <View style={{ backgroundColor: '#F0FDF4', paddingHorizontal: 10, paddingVertical: 4, borderRadius: 12 }}>
                <Text style={{ fontSize: 11, fontWeight: '700', color: '#1F7A3E' }}>Month {cycleMonth} of {cycleTotalMonths}</Text>
              </View>
            </View>
            
            <ScrollView 
              ref={journeyScrollRef}
              horizontal 
              showsHorizontalScrollIndicator={false} 
              contentContainerStyle={{ paddingVertical: 8, paddingHorizontal: 4 }}
            >
              <View style={{ flexDirection: 'row', alignItems: 'flex-start', position: 'relative' }}>
                {/* Background Connecting Line */}
                <View 
                  style={{ 
                    position: 'absolute', 
                    top: 18, 
                    left: 32, 
                    width: 902, 
                    height: 3, 
                    backgroundColor: '#E5E7EB', 
                    zIndex: 0 
                  }} 
                />

                {/* Active Progress Line — connects cleanly up to current month */}
                {cycleMonth > 1 && (
                  <View 
                    style={{ 
                      position: 'absolute', 
                      top: 18, 
                      left: 32, 
                      width: Math.min(902, (cycleMonth - 1) * 82), 
                      height: 3, 
                      backgroundColor: '#1F7A3E', 
                      zIndex: 1 
                    }} 
                  />
                )}
                
                {[
                  { m: 1, label: "Start", target: "10 visits cut", focus: "Foundation habit: show up regularly at your primary gym." },
                  { m: 2, label: "Build", target: "10 visits cut", focus: "Consistency building: establish your weekly schedule." },
                  { m: 3, label: "Habit", target: "10 visits cut", focus: "Automatic routine: working out becomes second nature." },
                  { m: 4, label: "Momentum", target: "10 visits cut", focus: "Expanding frequency: start exploring network partner gyms." },
                  { m: 5, label: "Discipline", target: "15 visits cut", focus: "Progression phase: deeper consistency at primary gym." },
                  { m: 6, label: "Strength", target: "15 visits cut", focus: "Half-year milestone: peak consistency & habit lock-in." },
                  { m: 7, label: "Power", target: "15 visits cut", focus: "Advanced stamina: challenge new workout disciplines." },
                  { m: 8, label: "Rhythm", target: "15 visits cut", focus: "Unbreakable streak: fitness effortless & integrated." },
                  { m: 9, label: "Drive", target: "15 visits cut", focus: "High performance: building strength and resilience." },
                  { m: 10, label: "Lifestyle", target: "15 visits cut", focus: "Mastery phase: living the athletic mindset." },
                  { m: 11, label: "Peak", target: "15 visits cut", focus: "Peak condition: finishing the transformation strong." },
                  { m: 12, label: "Champion", target: "15 visits cut", focus: "1-Year Transformation Complete: Champion level fitness participant." },
                ].map(({ m, label, target, focus }) => {
                  const isCompleted = cycleMonth > m;
                  const isCurrent = cycleMonth === m;
                  return (
                    <Pressable 
                      key={m} 
                      onPress={() => Alert.alert(`Month ${m} — ${label}`, `Target: ${target}\nFocus: ${focus}${isCurrent ? '\n\nYour current month' : isCompleted ? '\n\nCompleted' : ''}`)}
                      style={{ alignItems: 'center', zIndex: 2, marginRight: m === 12 ? 8 : 18, width: 64 }}
                    >
                      <View style={{ 
                        width: isCurrent ? 38 : 34, 
                        height: isCurrent ? 38 : 34, 
                        borderRadius: 19, 
                        backgroundColor: isCompleted ? '#1F7A3E' : isCurrent ? '#FFFFFF' : '#F3F4F6', 
                        justifyContent: 'center', 
                        alignItems: 'center', 
                        marginBottom: 6, 
                        borderWidth: isCurrent ? 2.5 : 0, 
                        borderColor: '#1F7A3E',
                        shadowColor: isCurrent ? '#1F7A3E' : '#000',
                        shadowOffset: { width: 0, height: 2 },
                        shadowOpacity: isCurrent ? 0.35 : 0.05,
                        shadowRadius: 4,
                        elevation: isCurrent ? 3 : 1,
                      }}>
                        {isCompleted ? (
                          <Ionicons name="checkmark" size={17} color="white" />
                        ) : (
                          <Text style={{ fontSize: 11, fontWeight: '800', color: isCurrent ? '#1F7A3E' : '#6B7280' }}>
                            M{m}
                          </Text>
                        )}
                      </View>
                      <Text 
                        numberOfLines={1}
                        style={{ 
                          fontSize: 10, 
                          fontWeight: isCurrent ? '800' : '600', 
                          color: isCurrent ? '#1F7A3E' : isCompleted ? '#374151' : '#6B7280', 
                          textAlign: 'center' 
                        }}
                      >
                        {label}
                      </Text>
                      {isCurrent && (
                        <View style={{ backgroundColor: '#DCFCE7', paddingHorizontal: 5, paddingVertical: 1.5, borderRadius: 5, marginTop: 3 }}>
                          <Text style={{ fontSize: 8, fontWeight: '800', color: '#1F7A3E' }}>YOU</Text>
                        </View>
                      )}
                    </Pressable>
                  );
                })}
              </View>
            </ScrollView>
          </View>

          {/* Recent Activity */}
          <View style={{ backgroundColor: '#FFFFFF', borderRadius: 20, padding: 20, marginBottom: 16, borderWidth: 1, borderColor: '#F3F4F6', shadowColor: '#000', shadowOffset: { width: 0, height: 1 }, shadowOpacity: 0.05, shadowRadius: 3, elevation: 1 }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
              <Text style={{ fontSize: 16, fontWeight: '700', color: '#111827' }}>Recent Activity</Text>
              {pastBookings && pastBookings.length > 0 && (
                <Pressable
                  disabled={openingHistory}
                  onPress={() => {
                    if (openingLock.current) return;
                    const started = ackRoute("Opening…", () => router.push("/booking-history" as any), () => {
                      openingLock.current = false;
                      setOpeningHistory(false);
                    });
                    if (!started) return;
                    openingLock.current = true;
                    setOpeningHistory(true);
                  }}
                >
                  <Text style={{ fontSize: 12, fontWeight: '600', color: '#4C9A2A' }}>{openingHistory ? "Opening..." : "View all"}</Text>
                </Pressable>
              )}
            </View>
            
            <View>
              {pastBookings && pastBookings.length > 0 ? (
                pastBookings.slice(0, 5).map((activity, index) => (
                  <View key={activity.id} style={{ flexDirection: 'row', alignItems: 'center', marginBottom: index !== Math.min(pastBookings.length, 5) - 1 ? 16 : 0 }}>
                    <View style={{ width: 44, height: 50, borderRadius: 12, backgroundColor: '#F9FCF8', justifyContent: 'center', alignItems: 'center', marginRight: 12, borderWidth: 1, borderColor: '#F0F5EE' }}>
                      <Text style={{ fontSize: 10, fontWeight: '700', color: '#4C9A2A' }}>VISIT</Text>
                      <Text style={{ fontSize: 14, fontWeight: '800', color: '#4C9A2A' }}>#{index + 1}</Text>
                    </View>
                    
                    <View style={{ width: 34, height: 34, borderRadius: 17, backgroundColor: '#F3F4F6', justifyContent: 'center', alignItems: 'center', marginRight: 12 }}>
                      <Ionicons name="barbell" size={16} color="#4B5563" />
                    </View>
                    
                    <View style={{ flex: 1 }}>
                      <Text style={{ fontSize: 14, fontWeight: '700', color: '#111827', marginBottom: 2 }}>{activity.gymName}</Text>
                      <Text style={{ fontSize: 11, color: '#6B7280' }}>{activity.date} • {activity.time} · <Text style={{ color: '#4C9A2A', fontWeight: '600' }}>{activity.status}</Text></Text>
                    </View>
                    
                    <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                      <Ionicons name="checkmark-circle" size={20} color="#4C9A2A" />
                    </View>
                  </View>
                ))
              ) : (
                <View style={{ alignItems: 'center', paddingVertical: 16 }}>
                  <Ionicons name="fitness-outline" size={32} color="#9CA3AF" style={{ marginBottom: 6 }} />
                  <Text style={{ fontSize: 13, color: '#374151', fontWeight: '700', marginBottom: 4 }}>No completed workouts yet</Text>
                  <Text style={{ fontSize: 11, color: '#6B7280', textAlign: 'center' }}>Your verified check-ins and completed gym visits will automatically appear here.</Text>
                </View>
              )}
            </View>
          </View>

        </View>
      </ScrollView>
    </SafeAreaView>
  );
}
