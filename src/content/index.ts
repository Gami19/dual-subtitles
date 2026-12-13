import { platformFor } from '../platforms';
import { startPlatform } from './controller';

const platform = platformFor(new URL(location.href));
if (platform) startPlatform(platform);
