// Auto-generated TypeScript declarations for XML component import.
// DO NOT EDIT — this file is regenerated during build.
//
// Source component: FocusBoundaryBaseShim
// Extends: Group

import type { IGroupProps } from "@roku-sdk/components";
import type { TypedXmlComponent } from "@roku-sdk/interfaces";

interface FocusBoundaryBaseShimFields {
    keyEvent: Record<string, unknown>;
    handleAllKeys: boolean;
    handledKeys: Record<string, unknown>;
    /** @default "false" */
    focusActive: boolean;
    /** @default "" */
    focusPath: string;
}

export interface IFocusBoundaryBaseShimProps extends IGroupProps, Partial<FocusBoundaryBaseShimFields> {}

declare const _default: TypedXmlComponent<"FocusBoundaryBaseShim", FocusBoundaryBaseShimFields>;
export default _default;

declare module "@roku-sdk/solid" {
    namespace JSX {
        interface IntrinsicElements {
            focusBoundaryBaseShim: IFocusBoundaryBaseShimProps;
        }
    }
}

declare module "@roku-sdk/solid/jsx-runtime" {
    namespace JSX {
        interface IntrinsicElements {
            focusBoundaryBaseShim: IFocusBoundaryBaseShimProps;
        }
    }
}

declare module "solid-js" {
    namespace JSX {
        interface IntrinsicElements {
            focusBoundaryBaseShim: IFocusBoundaryBaseShimProps;
        }
    }
}
