import {configured} from "../../server/acr.mjs";
import {json} from "../../server/common.mjs";
export function onRequestGet({env}) {
  return json({external_available:configured(env),lyrics_available:Boolean(env.MUSIXMATCH_API_KEY)});
}
