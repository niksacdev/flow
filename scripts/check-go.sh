#!/bin/sh
set -eu
cd launcher
unformatted=$(gofmt -l .)
if [ -n "$unformatted" ]; then
  printf 'Format these launcher files with gofmt:\n%s\n' "$unformatted" >&2
  exit 1
fi
go vet ./...
go test ./...
