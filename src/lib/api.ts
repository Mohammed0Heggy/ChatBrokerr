import { supabase } from "./supabase";

export type Category = {
  id: number;
  title: string;
};

export type Seller = {
  id: number;
  name: string | null;
  image: string | null;
  image_key: string | null;
  is_verified: boolean | null;
};

export type Review = {
  author_name: string;
  rate: number;
  title: string | null;
  description: string | null;
  created_at?: string | null;
};

export type Listing = {
  id: number;
  title: string;
  description: string | null;
  price: number;
  city: string | null;
  image: string | null;
  image_key: string | null;
  rate: number;
  deal: string | null;
  discount: number | null;
  duration: number | null;
  enum_durations: string | null;
  created_at: string;
  listing_state: string;
  condition: string | null;
  rooms: number | null;
  size_m2: number | null;
  category: Category | null;
  seller: Seller | null;
  product_images?: { id: number; image: string | null; image_key: string | null; position: number }[];
  reviews?: Review[];
};

export type MyProfile = {
  id: number;
  name: string | null;
  email: string | null;
  phone_number: string | null;
  image: string | null;
  image_key: string | null;
  is_blocked: boolean | null;
};

const LIST_COLUMNS = [
  "id",
  "title",
  "description",
  "price",
  "city",
  "image",
  "image_key",
  "rate",
  "deal",
  "discount",
  "duration",
  "enum_durations",
  "created_at",
  "listing_state",
  "condition",
  "rooms",
  "size_m2",
  "category:categories(id,title)",
  "seller:profiles(id,name,image,image_key,is_verified)",
].join(",");

// The product page adds the gallery and the reviews, the same two relations the
// website's product page asks for.
const DETAIL_COLUMNS = [
  LIST_COLUMNS,
  "product_images(id,image,image_key,position)",
  "reviews(author_name,rate,title,description,created_at)",
].join(",");

const messageOf = (error: { message?: string } | null) =>
  error?.message || "مش قادر أوصل للبيانات، جرّب تاني";

export async function getListings(categoryId?: number | null): Promise<Listing[]> {
  let query = supabase
    .from("products")
    .select(LIST_COLUMNS)
    .eq("listing_state", "active")
    .eq("is_hidden", false)
    .order("created_at", { ascending: false })
    .limit(60);

  if (categoryId) query = query.eq("category_id", categoryId);

  const { data, error } = await query;
  if (error) throw new Error(messageOf(error));
  return (data ?? []) as unknown as Listing[];
}

export async function getCategories(): Promise<Category[]> {
  const { data, error } = await supabase
    .from("categories")
    .select("id,title")
    .order("id", { ascending: true });

  if (error) throw new Error(messageOf(error));
  return (data ?? []) as Category[];
}

export async function getListing(id: number): Promise<Listing | null> {
  const { data, error } = await supabase
    .from("products")
    .select(DETAIL_COLUMNS)
    .eq("id", id)
    .maybeSingle();

  if (error) throw new Error(messageOf(error));
  return (data ?? null) as unknown as Listing | null;
}

// ------------------------------------------------------------------ profile --

// public.profiles no longer exposes email or phone through the API; the
// my_profile view returns the caller's own row, contact details included.
export async function getMyProfile(): Promise<MyProfile | null> {
  const { data, error } = await supabase
    .from("my_profile")
    .select("id,name,email,phone_number,image,image_key,is_blocked")
    .limit(1)
    .maybeSingle();

  if (error) throw new Error(messageOf(error));
  return (data ?? null) as MyProfile | null;
}

// A new account has no profiles row yet. The website creates one on first
// sign-in, and the phone does the same so both share one profile.
export async function createMyProfile(input: {
  authId: string;
  name: string;
  email: string;
  phone?: string;
}): Promise<void> {
  const { error } = await supabase.from("profiles").insert({
    auth_id: input.authId,
    name: input.name,
    email: input.email,
    phone_number: input.phone || null,
  });
  if (error) throw new Error(messageOf(error));
}

// ---------------------------------------------------------------- favourites --

export async function listFavorites(profileId: number): Promise<Listing[]> {
  const { data, error } = await supabase
    .from("favorites")
    .select(`created_at,product:products(${LIST_COLUMNS})`)
    .eq("user_id", profileId)
    .order("created_at", { ascending: false });

  if (error) throw new Error(messageOf(error));
  const rows = (data ?? []) as unknown as { product: Listing | null }[];
  return rows
    .map((row) => row.product)
    .filter((product): product is Listing => Boolean(product))
    .filter((product) => product.listing_state === "active");
}

export async function addFavorite(profileId: number, productId: number): Promise<void> {
  const { error } = await supabase
    .from("favorites")
    .upsert(
      { user_id: profileId, product_id: productId },
      { onConflict: "user_id,product_id" }
    );
  if (error) throw new Error(messageOf(error));
}

export async function removeFavorite(profileId: number, productId: number): Promise<void> {
  const { error } = await supabase
    .from("favorites")
    .delete()
    .eq("user_id", profileId)
    .eq("product_id", productId);
  if (error) throw new Error(messageOf(error));
}

export async function listFavoriteIds(profileId: number): Promise<number[]> {
  const { data, error } = await supabase
    .from("favorites")
    .select("product_id")
    .eq("user_id", profileId);
  if (error) throw new Error(messageOf(error));
  return ((data ?? []) as { product_id: number }[]).map((row) => row.product_id);
}


// --------------------------------------------------------------------- cart --
// The cart is a row per person per listing now, so the phone and the website
// show the same one (supabase/cart-shared-20261221.sql).

export type CartProduct = {
  id: number;
  title: string;
  image: string | null;
  image_key: string | null;
  price: number;
  city: string | null;
  listing_state: string;
};

export async function listCart(profileId: number): Promise<CartProduct[]> {
  const { data, error } = await supabase
    .from("cart_items")
    .select("created_at,product:products(id,title,image,image_key,price,city,listing_state)")
    .eq("user_id", profileId)
    .order("created_at", { ascending: true });

  if (error) throw new Error(messageOf(error));
  const rows = (data ?? []) as unknown as { product: CartProduct | null }[];
  return rows
    .map((row) => row.product)
    .filter((product): product is CartProduct => Boolean(product))
    .filter((product) => product.listing_state === "active");
}

export async function addCartItem(profileId: number, productId: number): Promise<void> {
  // ignoreDuplicates keeps this to a plain ON CONFLICT DO NOTHING: adding the
  // same listing twice is a no-op and needs no update policy on the table.
  const { error } = await supabase
    .from("cart_items")
    .upsert(
      { user_id: profileId, product_id: productId },
      { onConflict: "user_id,product_id", ignoreDuplicates: true }
    );
  if (error) throw new Error(messageOf(error));
}

export async function removeCartItem(profileId: number, productId: number): Promise<void> {
  const { error } = await supabase
    .from("cart_items")
    .delete()
    .eq("user_id", profileId)
    .eq("product_id", productId);
  if (error) throw new Error(messageOf(error));
}

export async function clearCartItems(profileId: number): Promise<void> {
  const { error } = await supabase.from("cart_items").delete().eq("user_id", profileId);
  if (error) throw new Error(messageOf(error));
}
