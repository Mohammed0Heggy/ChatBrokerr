import type { ImageSourcePropType } from "react-native";

// Rows that were seeded from the website's bundled pictures keep a short key
// (image_key) instead of a URL, exactly as the web app does. These five files
// are the same pictures, copied into the app so those listings still show a
// photo instead of a grey box.
const LOCAL: Record<string, ImageSourcePropType> = {
  villa: require("../../assets/images/villa.png"),
  villa_pool: require("../../assets/images/villa3.png"),
  phones: require("../../assets/images/slider4.png"),
  cookware: require("../../assets/images/prod3.png"),
  haircare: require("../../assets/images/slider1.png"),
  avatar: require("../../assets/images/avatar.png"),
};

type PictureRow = {
  image?: string | null;
  image_key?: string | null;
};

export const pictureOf = (row: PictureRow | null | undefined): ImageSourcePropType | null => {
  if (!row) return null;
  if (row.image) return { uri: row.image };
  if (row.image_key && LOCAL[row.image_key]) return LOCAL[row.image_key];
  return null;
};
