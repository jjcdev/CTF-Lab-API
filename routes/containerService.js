const { execSync } = require('child_process');

const models = require('../models');
const logger = require('../lib/logger');
const { NotFoundError } = require('../lib/errors');

/**
 * Liste les conteneurs CTF
 */
async function listContainers() {
    try {
        const output = execSync(
            'docker ps -a --filter "label=ctf-lab=true" --format "{{.Names}}|{{.Status}}|{{.Ports}}"',
            { encoding: 'utf-8' }
        );

        const containers = output.split('\n')
            .filter(line => line.trim())
            .map(line => {
                const [name, status, ports] = line.split('|');
                const teamMatch = name.match(/ctf-term-(\d+)/);
                const teamNum = teamMatch ? teamMatch[1] : null;

                return {
                    teamId: teamNum ? `team-${teamNum}` : null,
                    containerName: name,
                    status: status.toLowerCase().includes('up') ? 'running' : 'stopped',
                    statusRaw: status,
                    ports,
                };
            });

        // Enrichir avec les stats
        for (const c of containers) {
            if (c.status === 'running') {
                try {
                    const stats = execSync(
                        `docker stats ${c.containerName} --no-stream --format "{{.CPUPerc}}|{{.MemUsage}}"`,
                        { encoding: 'utf-8' }
                    );
                    const [cpu, mem] = stats.trim().split('|');
                    c.cpuPercent = parseFloat(cpu);
                    c.memoryMb = parseInt(mem);
                } catch (err) {
                    c.cpuPercent = 0;
                    c.memoryMb = 0;
                }
            }
        }

        return containers;
    } catch (err) {
        logger.error('Erreur listing conteneurs', { error: err.message });
        return [];
    }
}

/**
 * Réinitialise le terminal d'une équipe
 */
async function resetTerminal(teamId, adminUserId) {
    const match = teamId.match(/team-(\d+)/);
    if (!match) throw new NotFoundError('Équipe');

    const binomeNum = match[1].padStart(2, '0');
    const containerName = `ctf-term-${binomeNum}`;

    try {
        // Vérifier que le conteneur existe
        execSync(`docker inspect ${containerName}`, { stdio: 'ignore' });

        // Redémarrer
        execSync(`docker restart ${containerName}`, { stdio: 'ignore' });

        logger.security(`Terminal réinitialisé: ${teamId}`, { adminUserId });

        await models.SecurityLog.create({
            type: 'TERMINAL_RESET',
            severity: 'medium',
            team_id: teamId,
            message: `Terminal réinitialisé par admin`,
            metadata_json: { adminUserId, containerName },
        });

        return { success: true, teamId, containerName };
    } catch (err) {
        logger.error('Erreur reset terminal', { teamId, error: err.message });
        throw new Error(`Impossible de réinitialiser le terminal: ${err.message}`);
    }
}

module.exports = {
    listContainers,
    resetTerminal,
};