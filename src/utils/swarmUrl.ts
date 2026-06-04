import { config } from "../config";

/**
 * Build a public Swarm gateway URL: `${SWARM_GATEWAY_URL}/bzz/<ref>[/<path>]`.
 *
 * `refAndPath` may be a bare reference ("abc123…") or a manifest path
 * ("abc123…/file.png"). Used for the human-facing `ipfsUrl` field and for the
 * `image` URL embedded in each metadata JSON.
 */
export function swarmBzzUrl(refAndPath: string): string {
  return `${config.swarmGatewayUrl}/bzz/${refAndPath}`;
}

/**
 * Build the contract baseURI: `${SWARM_GATEWAY_URL}/bzz/<ref>/` (trailing slash
 * required). The ERC-1155 contract appends `<tokenId>.json` to resolve each
 * token's metadata.
 */
export function swarmBaseUri(ref: string): string {
  return `${config.swarmGatewayUrl}/bzz/${ref}/`;
}
