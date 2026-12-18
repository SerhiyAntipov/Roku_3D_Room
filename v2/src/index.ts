// Copyright (c) 2026 Roku, Inc.
// SPDX-License-Identifier: MIT

import "./compiled-components/FocusBoundaryBaseShim.xml";
import "./compiled-components/BaseAppScene.xml";

import { enableExceptionTagging, main, registerAnchorNode } from "@roku-sdk/rsg-ts";

import CorridorTest from "./components/corridor-test";
import SkyTest from "./components/sky-test";
import StripWallTest from "./components/strip-wall-test";
import WallTest from "./components/wall-test";
import V2 from "./components/v2";

main(() => {
    enableExceptionTagging();
    console.log("Registering V2");
    registerAnchorNode(V2);
    registerAnchorNode(SkyTest);
    registerAnchorNode(WallTest);
    registerAnchorNode(StripWallTest);
    registerAnchorNode(CorridorTest);
});
