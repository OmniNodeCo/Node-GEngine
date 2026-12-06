# RPM spec for Node-GEngine. Built by .github/workflows/release.yml.
# Pass --define "gengine_version X.Y.Z" to rpmbuild.
# The binary is a self-contained pkg snapshot: disable auto-deps, stripping
# and debuginfo so rpmbuild does not touch it.
%global __os_install_post %{nil}
%global debug_package %{nil}

Name:           node-gengine
Version:        %{gengine_version}
Release:        1%{?dist}
Summary:        Drag-and-drop no-code 2D game engine
License:        MIT
URL:            https://github.com/OmniNodeCo/Node-GEngine
BuildArch:      x86_64
AutoReqProv:    no

%description
Node-GEngine is a browser-based 2D game engine with a drag-and-drop,
no-code editor, Blueprint-style visual scripting, an animation timeline,
and Roblox (Luau) game export. This package installs the standalone
executable, desktop entry, and application icon.

%prep
# Prebuilt binary; nothing to unpack.

%build
# Prebuilt binary; nothing to build.

%install
rm -rf %{buildroot}
install -D -m 755 %{_sourcedir}/node-gengine %{buildroot}%{_bindir}/node-gengine
install -D -m 644 %{_sourcedir}/node-gengine.desktop %{buildroot}%{_datadir}/applications/node-gengine.desktop
install -D -m 644 %{_sourcedir}/icon.png %{buildroot}%{_datadir}/icons/hicolor/512x512/apps/node-gengine.png

%files
%{_bindir}/node-gengine
%{_datadir}/applications/node-gengine.desktop
%{_datadir}/icons/hicolor/512x512/apps/node-gengine.png
