// Copy of the emblem list in frontend/src/constants/partyLogos.tsx.
import { Image } from "react-native";

const INEC_ASSET = "https://inecnigeria.org/_nuxt/";

export const partyLogoUrls: Record<string, string> = {
  A: "https://accordofficial.com/membership-registration/img/accordnewlogo.jpeg",
  AA: `${INEC_ASSET}action-alliance-aa_logo.DQolkzM6.jpg`,
  AAC: `${INEC_ASSET}african-action-congress-aac_logo.BiPR0ZxO.jpg`,
  ADC: `${INEC_ASSET}african-democratic-congress-adc_logo.DBilnanA.jpg`,
  ADP: `${INEC_ASSET}action-democratic-party-adp_logo.7qxyEaV2.png`,
  APC: `${INEC_ASSET}all-progressives-congress-apc_logo.CSXCWB6p.jpg`,
  APGA: `${INEC_ASSET}all-progressives-grand-alliance-apga_logo.PfgYjSjV.jpg`,
  APM: `${INEC_ASSET}allied-peoples-movement-apm_logo.BQN54Bkl.jpg`,
  APP: `${INEC_ASSET}action-peoples-party-app_logo.BhRwRU7M.png`,
  BP: `${INEC_ASSET}boot-party-bp_logo.Br5O5Wf6.jpg`,
  DLA: `${INEC_ASSET}democratic-leadership-alliance-dla_logo.B-mFJlad.jpg`,
  LP: `${INEC_ASSET}labour-party-lp_logo.SV1XCjLU.jpg`,
  NDP: `${INEC_ASSET}national-democratic-party_logo.B2wV2anp.jpg`,
  // Bundled with the app.
  NDC: Image.resolveAssetSource(require("../assets/ndc-logo.jpg")).uri,
  NNPP: `${INEC_ASSET}new-nigeria-peoples-party-nnpp_logo.DkfmFai5.jpg`,
  NRM: `${INEC_ASSET}national-rescue-movement-nrm_logo.BUg-M2QT.png`,
  PDP: `${INEC_ASSET}peoples-democratic-party-pdp_logo.D7bjcnnk.png`,
  PRP: `${INEC_ASSET}peoples-redemption-party-prp_logo.C8_o4OQI.png`,
  SDP: `${INEC_ASSET}social-democratic-party-sdp_logo.DhlQ2VXw.png`,
  YP: `${INEC_ASSET}youth-party-yp_logo.CLRm4uyn.png`,
  YPP: `${INEC_ASSET}young-progressive-party-ypp_logo.Biw28-Pp.jpeg`,
  ZLP: `${INEC_ASSET}zenith-labour-party-zlp_logo.B_S46I7c.jpg`,
};
