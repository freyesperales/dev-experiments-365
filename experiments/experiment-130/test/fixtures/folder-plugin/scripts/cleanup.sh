#!/usr/bin/env bash
trap 'rm -rf "$TMPDIR_X"' EXIT
rm -rf "$BUILD_DIR"/
