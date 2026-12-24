import { StyleSheet, Text, View } from "react-native";
import { DEAL_LABELS, type Deal } from "../lib/format";
import { colors, radius } from "../lib/theme";

// Same idea as the website's badge: "for sale" is the filled navy one, rent and
// swap are the light cream ones, so the way a listing is offered is readable at
// a glance.
export default function DealChip({ deal, compact }: { deal: Deal; compact?: boolean }) {
  const light = deal !== "buy";
  return (
    <View
      style={[
        styles.chip,
        compact && styles.chipCompact,
        { backgroundColor: light ? colors.cream : colors.navy },
      ]}
    >
      <Text
        numberOfLines={1}
        style={[
          styles.text,
          compact && styles.textCompact,
          { color: light ? colors.navy : "#ffffff" },
        ]}
      >
        {DEAL_LABELS[deal]}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  chip: {
    borderRadius: radius.sm,
    paddingHorizontal: 10,
    paddingVertical: 5,
    alignSelf: "flex-start",
  },
  chipCompact: { paddingHorizontal: 7, paddingVertical: 3, borderRadius: 7 },
  text: { fontSize: 12, fontWeight: "700", writingDirection: "rtl" },
  textCompact: { fontSize: 10 },
});
