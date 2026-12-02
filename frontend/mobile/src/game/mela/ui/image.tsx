// A small stand-in for expo-image's <Image>, built on React Native's own Image, so the game needs no extra native
// package. It accepts the props the game passes (contentFit, cachePolicy, transition) and maps contentFit to resizeMode.
import React from 'react';
import { Image as RNImage, type ImageProps, type ImageResizeMode } from 'react-native';

type Props = Omit<ImageProps, 'resizeMode'> & {
  contentFit?: 'cover' | 'contain' | 'fill' | 'none' | 'scale-down';
  cachePolicy?: string;
  transition?: number;
};

const MODE: Record<NonNullable<Props['contentFit']>, ImageResizeMode> = {
  cover: 'cover', contain: 'contain', fill: 'stretch', none: 'center', 'scale-down': 'contain',
};

export function Image({ contentFit = 'cover', cachePolicy: _c, transition: _t, ...rest }: Props) {
  return <RNImage {...rest} resizeMode={MODE[contentFit]} />;
}
