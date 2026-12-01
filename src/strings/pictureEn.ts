// English strings of pictures for recipes saved from AI ideas (ADR 0013, #267); added to src/strings/en.ts by src/i18n.ts.
import type { pictureDe } from "./pictureDe";

export const pictureEn: Record<keyof typeof pictureDe, string> = {
  picErrKey: "The AI key is rejected for pictures.",
  picErrPaid: "Google makes pictures only with a paid key (billing switched on in Google AI Studio).",
  picErrLimit: "Your AI provider reports too many requests or no credit for pictures.",
  picErrModel: "The image model is unknown to your provider. Check “Image model” in the settings.",
  picErrAddress: "Your provider has no images endpoint at this address.",
  picErrDetail: "Your provider refused the picture ({detail}).",
  picErrHttp: "Your provider answered the picture request with error {status}.",
  picErrTimeout: "Your provider took too long for the picture.",
  picErrBad: "The picture request returned no usable image.",
  picAiFailed: "No picture from your AI: {reason} The recipe got a photo or a drawing instead.",
  picPriceRange: "{min} to {max}",
  cookPicTitle: "A picture for your recipes?",
  cookPicAsk:
    "Your AI can also make a picture for each recipe you save. That is one more request to your provider, about {price} cents each, billed to you. You can change this in the settings.",
  cookPicChanged: "The price has changed, about {price} cents per picture. Please read the question again.",
  cookPicYes: "Yes, make pictures",
  cookPicNo: "No, use free photos or drawings",
  setAiPictures: "Pictures from your AI",
  briefAiPictures: "Let your AI make a picture for a recipe saved from an idea (costs a few cents each).",
  setAiPicturesDesc:
    "When you save an idea from “What can I cook?”, your AI provider can make a picture of the dish with the same key (a few cents each, the price is named when you are asked). Ask once: asks before the first picture and remembers your answer. Without it, a freely licensed photo or a drawing is used.",
  setPicAsk: "Ask once",
  setPicOn: "Yes, make pictures",
  setPicOff: "No pictures from the AI",
  setAiImageModel: "Image model",
  briefAiImageModel: "The model that makes the pictures. Empty: the provider's own.",
  setAiImageModelDesc:
    "Only used for pictures from your AI. Empty uses the suggestion of your provider preset (OpenAI: gpt-image-2, Google Gemini: gemini-2.5-flash-image).",
  setFindPhotos: "Look for a free photo",
  briefFindPhotos: "Without a picture from your AI: search a freely licensed photo on Openverse for a saved idea.",
  setFindPhotosDesc:
    "Only when you save an idea as a recipe and your AI makes no picture: one search term in English goes to Openverse (api.openverse.org, no account), which returns openly licensed photos (CC0, public domain, CC BY, CC BY-SA). The photo's author and licence are written under the picture in the note. Off: the recipe gets a drawing.",
};
