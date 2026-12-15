import CrewForm, { isValidCrewName } from "@/components/crews/CrewForm";
import CrewScreenHeader from "@/components/crews/CrewScreenHeader";
import { ThemedText } from "@/components/themed-text";
import ThemedButton from "@/components/ui/ThemedButton";
import { Colors } from "@/constants/theme";
import { crewQueryKeys } from "@/hooks/crews/useMyCrews";
import { useQuery } from "@/hooks/useQuery";
import { getCrewDetails, getCrewErrorMessage, updateCrew } from "@/services/crew-service";
import { useUserStore } from "@/stores/user-store";
import type { CrewDetails } from "@builtmode/shared";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useState } from "react";
import { ActivityIndicator, Alert, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

export default function EditCrew() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const crewId = id ?? "";
  const uid = useUserStore((state) => state.user?.uid ?? "");

  // Usually already loaded by Crew Details, so this shows straight away.
  const { data: details, isLoading, error } = useQuery({
    queryKey: crewQueryKeys.details(crewId),
    queryFn: getCrewDetails,
    params: { crewId },
    enabled: !!crewId && !!uid,
  });

  const renderBody = () => {
    if (isLoading) return <ActivityIndicator accessibilityLabel="Loading crew" color={Colors.icon} style={styles.state} />;
    if (error || !details) {
      return <ThemedText style={styles.stateText}>{getCrewErrorMessage(error, "This crew is no longer available.")}</ThemedText>;
    }
    if (details.ownerUid !== uid) {
      return <ThemedText style={styles.stateText}>Only the crew owner can edit the crew.</ThemedText>;
    }
    return <EditCrewForm details={details} />;
  };

  return (
    <KeyboardAvoidingView style={styles.screen} behavior={Platform.OS === "ios" ? "padding" : "height"}>
      <SafeAreaView style={styles.screen} edges={["top", "bottom"]}>
        <CrewScreenHeader title="EDIT CREW" />
        {renderBody()}
      </SafeAreaView>
    </KeyboardAvoidingView>
  );
}

/** Kept separate so the fields start from the crew's saved name and description. */
function EditCrewForm({ details }: { details: CrewDetails }) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [name, setName] = useState(details.name);
  const [description, setDescription] = useState(details.description ?? "");

  const hasChanges = name.trim() !== details.name || description.trim() !== (details.description ?? "");

  const { mutate: save, isPending: isSaving } = useMutation({
    mutationFn: () => updateCrew({ crewId: details.crewId, name, description }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: crewQueryKeys.details(details.crewId) });
      queryClient.invalidateQueries({ queryKey: crewQueryKeys.myCrews });
      router.back();
    },
    onError: (failure) => Alert.alert("Couldn't save changes", getCrewErrorMessage(failure)),
  });

  return (
    <>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <CrewForm
          name={name}
          description={description}
          onChangeName={setName}
          onChangeDescription={setDescription}
          editable={!isSaving}
        />
      </ScrollView>
      <View style={styles.footer}>
        <ThemedButton
          title="SAVE CHANGES"
          disabled={!isValidCrewName(name) || !hasChanges || isSaving}
          isLoading={isSaving}
          onPress={() => save()}
        />
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Colors.background.primary },
  content: { padding: 24 },
  state: { paddingVertical: 48 },
  stateText: { fontSize: 14, color: Colors.text.secondary, textAlign: "center", padding: 48 },
  footer: { paddingHorizontal: 24, paddingTop: 12, paddingBottom: 8, borderTopWidth: 1, borderTopColor: Colors.cardBorder },
});
