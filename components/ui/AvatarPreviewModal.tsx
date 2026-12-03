import { usePublicProfile } from "@/hooks/user/usePublicProfile";
import { Image, Modal, Pressable, StyleSheet, useWindowDimensions } from "react-native";

type Props = {
  uid?: string;
  visible: boolean;
  avatarUrl?: string | null;
  onClose: () => void;
};

/**
 * Full-screen overlay that shows a user's avatar at a large size.
 * Tapping anywhere (or the Android back button) closes it.
 */
const AvatarPreviewModal = ({ uid = "", visible, avatarUrl = null, onClose }: Props) => {
  const { profile } = usePublicProfile(uid);
  const { width } = useWindowDimensions();
  const previewSize = width * 0.8;

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose} accessibilityLabel="Close profile picture">
        <Image
          source={{ uri: avatarUrl ?? profile?.avatarUrl! }}
          style={{
            width: previewSize,
            height: previewSize,
            // Same corner ratio as Avatar so the enlarged photo looks like the same shape.
            borderRadius: previewSize * 0.26,
          }}
          resizeMode="cover"
        />
      </Pressable>
    </Modal>
  );
};

export default AvatarPreviewModal;

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: "rgba(0, 0, 0, 0.85)",
    justifyContent: "center",
    alignItems: "center",
  },
});
