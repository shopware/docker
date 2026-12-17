import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import test from 'node:test';

const families = {
    fpm: ['fpm', 'fpm-otel', 'caddy', 'nginx', 'caddy-otel', 'nginx-otel', 'caddy-dev', 'nginx-dev'],
    frankenphp: ['frankenphp', 'frankenphp-otel'],
};

for (const pullRequest of [false, true]) {
    for (const [family, targets] of Object.entries(families)) {
        test(`${family}: preserve all ${pullRequest ? 'PR' : 'release'} tags and platforms`, () => {
            const options = {
                encoding: 'utf8',
                env: {
                    ...process.env,
                    imageSuffix: pullRequest ? '-ci-test' : '',
                    tagPrefix: pullRequest ? '123-' : '',
                },
                stdio: ['ignore', 'pipe', 'pipe'],
            };
            const definition = JSON.parse(execFileSync('docker', [
                'buildx', 'bake', '-f', 'v1/docker-bake.hcl',
                '-f', `v1/${family}/docker-bake.hcl`, '--print', ...targets,
            ], options));
            const matrix = JSON.parse(execFileSync(process.execPath, [
                'scripts/bake-matrix.mjs', family, ...targets,
            ], options));

            // Source builds are linked as build contexts and must not be published on their own.
            const publishable = Object.keys(definition.target).filter(name => definition.target[name].tags?.length);
            assert.deepEqual(matrix.include.map(entry => entry.target).sort(), publishable.sort());
            const phpRefs = new Set();
            const baseImage = new RegExp(`^${family}-(\\d+-\\d+)$`);
            const minors = publishable.flatMap(name => name.match(baseImage)?.slice(1) ?? []);
            assert.ok(minors.length > 0);
            for (const minor of minors) {
                const phpBase = family === 'fpm' ? `php-fpm-alpine-${minor}` : `php-zts-trixie-${minor}`;
                const source = definition.target[phpBase];
                const match = source.context.match(/^https:\/\/github\.com\/docker-library\/php\.git#([a-f0-9]{40}):(.+)$/);
                assert.ok(match, `${phpBase} must use a pinned upstream PHP Dockerfile`);
                phpRefs.add(match[1]);
                const version = minor.replace('-', '.');
                if (family === 'fpm') {
                    assert.ok(match[2].startsWith(`${version}/alpine`));
                    assert.ok(match[2].endsWith('/fpm'));
                    assert.equal(definition.target[`fpm-${minor}`].contexts.base, `target:${phpBase}`);
                } else {
                    assert.equal(match[2], `${version}/trixie/zts`);
                    const upstream = `frankenphp-upstream-${minor}`;
                    assert.equal(definition.target[upstream].contexts['php-base'], `target:${phpBase}`);
                    assert.equal(definition.target[`frankenphp-${minor}`].contexts.base, `target:${upstream}`);
                }
                assert.ok(!publishable.includes(phpBase));
            }
            assert.equal(phpRefs.size, 1);
            for (const entry of matrix.include) {
                const target = definition.target[entry.target];
                const published = entry.images.split('\n').flatMap(image => entry.tags.split('\n').map(line => {
                    assert.match(line, /^type=raw,value=/);
                    return `${image}:${line.slice('type=raw,value='.length)}`;
                }));
                assert.deepEqual(published.sort(), [...target.tags].sort());
                assert.deepEqual(target.platforms, ['linux/amd64', 'linux/arm64']);
                assert.ok(target.secret.some(secret => secret.id === 'composer_auth'));
                if (pullRequest) {
                    assert.ok(published.every(tag => tag.startsWith('ghcr.io/shopware/') && tag.includes('-ci-test:123-')));
                    if (target.contexts?.base?.includes('ghcr.io/shopware/')) {
                        assert.ok(target.contexts.base.includes('-ci-test:123-'));
                    }
                } else {
                    assert.ok(published.every(tag => !tag.includes('-ci-test')));
                }
            }
        });
    }
}
