import type { RewardIcon } from "./rewards";

/*
  Real photographs for the Rewards screen, hotlinked from Wikimedia Commons (never copied into the project).
  Every file was looked at before it was picked. The photos illustrate the kind of prize; none of them is the
  exact item a fan receives, so alt text describes what is in the picture, not the prize.

  Commons thumbnails are served only at its standard widths, so 1280px is the step closest to 1200px.
  Width and height are the served size, used for the aspect ratio so nothing shifts while a photo loads.
*/

export type RewardPhoto = {
  id: string;
  /** Direct image URL on upload.wikimedia.org. */
  src: string;
  width: number;
  height: number;
  /** What is actually in the picture. */
  alt: string;
  /** Short title for the credits list. */
  title: string;
  /** The file's page on Wikimedia Commons. */
  page: string;
  author: string;
  licence: string;
  licenceUrl: string;
  /** True when the photo shows Lech Poznań, so it is only shown to Lech fans. */
  lech: boolean;
};

const CC_BY_3 = { licence: "CC BY 3.0", licenceUrl: "https://creativecommons.org/licenses/by/3.0/" };
const CC_BY_SA_3 = { licence: "CC BY-SA 3.0", licenceUrl: "https://creativecommons.org/licenses/by-sa/3.0/" };
const CC_BY_SA_4 = { licence: "CC BY-SA 4.0", licenceUrl: "https://creativecommons.org/licenses/by-sa/4.0/" };
const CC0 = { licence: "CC0 1.0", licenceUrl: "https://creativecommons.org/publicdomain/zero/1.0/" };

export const PHOTOS = {
  lechShirt: {
    id: "lech-shirt",
    src: "https://upload.wikimedia.org/wikipedia/commons/thumb/1/13/Lech_Pozna%C5%84_2015_Robak_Dudka_Thomalla_Aziz_Tetteh_%28cropped%29.JPG/1280px-Lech_Pozna%C5%84_2015_Robak_Dudka_Thomalla_Aziz_Tetteh_%28cropped%29.JPG",
    width: 1280,
    height: 847,
    alt: "Four Lech Poznań signings on the pitch holding up blue Lech home shirts with their numbers, 2015",
    title: "Lech Poznań signings with their home shirts, 2015",
    page: "https://commons.wikimedia.org/wiki/File:Lech_Pozna%C5%84_2015_Robak_Dudka_Thomalla_Aziz_Tetteh_(cropped).JPG",
    author: "Roger Gorączniak",
    ...CC_BY_3,
    lech: true,
  },
  lechScarves: {
    id: "lech-scarves",
    src: "https://upload.wikimedia.org/wikipedia/commons/thumb/f/fc/Kibice_Lecha_2015.jpg/1280px-Kibice_Lecha_2015.jpg",
    width: 1280,
    height: 854,
    alt: "Lech Poznań fans holding up blue and white scarves in the stands, 2015",
    title: "Lech Poznań fans with scarves, 2015",
    page: "https://commons.wikimedia.org/wiki/File:Kibice_Lecha_2015.jpg",
    author: "Roger Gorączniak",
    ...CC_BY_3,
    lech: true,
  },
  lechBall: {
    id: "lech-ball",
    src: "https://upload.wikimedia.org/wikipedia/commons/d/d0/Puma_match_ball_2.jpg",
    width: 800,
    height: 534,
    alt: "Close-up of a Puma match ball printed with the names Lech Poznań and Jagiellonia",
    title: "Puma match ball in Poland",
    page: "https://commons.wikimedia.org/wiki/File:Puma_match_ball_2.jpg",
    author: "Roger Gorączniak",
    ...CC_BY_3,
    lech: true,
  },
  ball: {
    id: "ball",
    src: "https://upload.wikimedia.org/wikipedia/commons/thumb/7/7f/Adidas_soccer_ball_on_a_grass_pitch_%28Unsplash%29.jpg/1280px-Adidas_soccer_ball_on_a_grass_pitch_%28Unsplash%29.jpg",
    width: 1280,
    height: 853,
    alt: "A white football resting on a grass pitch",
    title: "Football on a grass pitch",
    page: "https://commons.wikimedia.org/wiki/File:Adidas_soccer_ball_on_a_grass_pitch_(Unsplash).jpg",
    author: "Peter Glaser (via Unsplash)",
    ...CC0,
    lech: false,
  },
  lechStands: {
    id: "lech-stands",
    src: "https://upload.wikimedia.org/wikipedia/commons/thumb/4/45/Lech_Poznan_fans_in_stadium.jpg/1280px-Lech_Poznan_fans_in_stadium.jpg",
    width: 1280,
    height: 854,
    alt: "Full home stands at the stadium in Poznań during a Lech Poznań match, 2010",
    title: "Lech Poznań fans in the stadium, 2010",
    page: "https://commons.wikimedia.org/wiki/File:Lech_Poznan_fans_in_stadium.jpg",
    author: "Roger Gorączniak",
    ...CC_BY_3,
    lech: true,
  },
  ticket: {
    id: "ticket",
    src: "https://upload.wikimedia.org/wikipedia/commons/thumb/3/3c/Football_ticket_Stal_Sanok_-_Arka_Gdynia_%282006-10-24%29.jpg/1280px-Football_ticket_Stal_Sanok_-_Arka_Gdynia_%282006-10-24%29.jpg",
    width: 1280,
    height: 945,
    alt: "A printed ticket for a Polish Cup match, Stal Sanok against Arka Gdynia, 2006",
    title: "Polish Cup match ticket, 2006",
    page: "https://commons.wikimedia.org/wiki/File:Football_ticket_Stal_Sanok_-_Arka_Gdynia_(2006-10-24).jpg",
    author: "Lowdown",
    ...CC_BY_SA_3,
    lech: false,
  },
  lechShop: {
    id: "lech-shop",
    src: "https://upload.wikimedia.org/wikipedia/commons/thumb/3/38/Lech_Poznan_shop.jpg/1280px-Lech_Poznan_shop.jpg",
    width: 1280,
    height: 960,
    alt: "The Lech Poznań club shop on Półwiejska street in Poznań at night, kit in the lit windows",
    title: "Lech Poznań shop, Półwiejska street",
    page: "https://commons.wikimedia.org/wiki/File:Lech_Poznan_shop.jpg",
    author: "MOs810",
    ...CC_BY_SA_4,
    lech: true,
  },
} satisfies Record<string, RewardPhoto>;

const FOR_LECH: Record<RewardIcon, RewardPhoto> = {
  shirt: PHOTOS.lechShirt,
  // No freely licensed photo of a signed Lech shirt exists; the home shirt photo stands in.
  signed: PHOTOS.lechShirt,
  scarf: PHOTOS.lechScarves,
  ball: PHOTOS.lechBall,
  ticket: PHOTOS.lechStands,
  voucher: PHOTOS.lechShop,
};

// Fans of other clubs never see Lech kit as "their" prize. No neutral shirt, signed shirt, scarf or club-shop
// photo with a usable licence was found, so those fall back to the drawing in the fan's club colours.
const FOR_OTHERS: Partial<Record<RewardIcon, RewardPhoto>> = {
  ball: PHOTOS.ball,
  ticket: PHOTOS.ticket,
};

export function rewardPhoto(icon: RewardIcon, teamId: string): RewardPhoto | null {
  return (teamId === "lech" ? FOR_LECH[icon] : FOR_OTHERS[icon]) ?? null;
}
