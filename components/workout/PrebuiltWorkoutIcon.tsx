import { PrebuiltWorkoutIconName } from "@/constants/prebuiltWorkouts";
import { Colors } from "@/constants/theme";
import { Image, ImageSourcePropType } from "react-native";

const ICON_SOURCES: Record<PrebuiltWorkoutIconName, ImageSourcePropType> = {
  upperBody: require("@/assets/icons/prebuilt/upper-body.png"),
  lowerBody: require("@/assets/icons/prebuilt/lower-body.png"),
  core: require("@/assets/icons/prebuilt/core.png"),
  fullBody: require("@/assets/icons/prebuilt/full-body.png"),
};

type Props = {
  name: PrebuiltWorkoutIconName;
  size?: number;
};

/** Draws one of the BuiltMode muscle icons. The PNGs are white shapes, tinted here with the accent color. */
const PrebuiltWorkoutIcon = ({ name, size = 44 }: Props) => {
  return (
    <Image
      source={ICON_SOURCES[name]}
      style={{ width: size, height: size, tintColor: Colors.accent.primary }}
      resizeMode="contain"
    />
  );
};

export default PrebuiltWorkoutIcon;
