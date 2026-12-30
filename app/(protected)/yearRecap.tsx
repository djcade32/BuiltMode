import NewerUserRecap from "@/components/recap/NewerUserRecap";
import RecapFrame from "@/components/recap/RecapFrame";
import RecapSlideContent, { hasSlashes, RecapSlashes } from "@/components/recap/RecapSlides";
import ShareRecapSheet from "@/components/recap/ShareRecapSheet";
import { ThemedText } from "@/components/themed-text";
import ThemedButton from "@/components/ui/ThemedButton";
import { Colors } from "@/constants/theme";
import { useYearRecap } from "@/hooks/user/useYearRecap";
import { getRecapSlides, isNewerUser, RECAP_YEAR } from "@/lib/utils/yearRecap";
import { useUserStore } from "@/stores/user-store";
import type { YearRecap } from "@builtmode/shared/schemas/yearRecap";
import { BottomSheetModalProvider } from "@gorhom/bottom-sheet";
import { useRouter } from "expo-router";
import { useState } from "react";
import { ActivityIndicator, StyleSheet, View } from "react-native";

const TITLE = `${RECAP_YEAR} recap`;

export default function YearRecapScreen() {
  const router = useRouter();
  const { data, isPending, isError, refetch } = useYearRecap();
  // A notification can open this screen with nothing behind it.
  const close = () => (router.canGoBack() ? router.back() : router.replace("/(protected)/(tabs)"));

  if (data?.status === "ready") return <RecapStory recap={data.recap} onClose={close} />;

  return (
    <RecapFrame title={TITLE} onClose={close}>
      <View style={styles.message}>
        {isPending ? (
          <ActivityIndicator color={Colors.accent.primary} accessibilityLabel="Loading your recap" />
        ) : isError ? (
          <>
            <ThemedText style={styles.messageText}>We couldn’t load your recap. Check your connection and try again.</ThemedText>
            <ThemedButton title="TRY AGAIN" onPress={() => void refetch()} />
          </>
        ) : (
          <ThemedText style={styles.messageText}>
            {data?.status === "none"
              ? `You have no workouts from ${RECAP_YEAR}. Log your next one to start this year’s story.`
              : "Your recap isn’t ready yet. It arrives after your last week of the year closes."}
          </ThemedText>
        )}
      </View>
    </RecapFrame>
  );
}

function RecapStory({ recap, onClose }: { recap: YearRecap; onClose: () => void }) {
  const username = useUserStore((state) => state.user?.username);
  const [index, setIndex] = useState(0);
  const [isSharing, setIsSharing] = useState(false);
  const openShare = () => setIsSharing(true);

  const slides = getRecapSlides(recap);
  const slide = slides[index];
  const isLast = index === slides.length - 1;

  return (
    // This screen is a native modal, so it needs its own provider. The app's would open the share sheet behind it.
    <BottomSheetModalProvider>
      {isNewerUser(recap) ? (
        <RecapFrame title={TITLE} onClose={onClose}>
          <NewerUserRecap recap={recap} onShare={openShare} />
        </RecapFrame>
      ) : (
        <RecapFrame
          // A new screen starts scrolled to the top.
          key={slide}
          title={TITLE}
          onClose={onClose}
          progress={{ index, count: slides.length }}
          onBack={index > 0 ? () => setIndex(index - 1) : undefined}
          onNext={isLast ? undefined : () => setIndex(index + 1)}
          background={hasSlashes(slide, recap) ? <RecapSlashes /> : null}
        >
          <RecapSlideContent slide={slide} recap={recap} onShare={openShare} onDone={onClose} />
        </RecapFrame>
      )}
      {isSharing ? <ShareRecapSheet recap={recap} username={username} onClose={() => setIsSharing(false)} /> : null}
    </BottomSheetModalProvider>
  );
}

const styles = StyleSheet.create({
  message: { flex: 1, justifyContent: "center", gap: 24 },
  messageText: { fontSize: 16, lineHeight: 24, color: Colors.gray, textAlign: "center" },
});
