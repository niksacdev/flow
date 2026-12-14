#!/bin/bash
set -eu
umask 077
export PATH=/usr/bin:/bin:/usr/sbin:/sbin
cd "$(dirname "$0")"
. scripts/install-mac.sh
check_launcher
exec "$launcher" --open
