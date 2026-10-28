/**
 * ============================================
 * HELPERS DE VALIDATION — Express-Validator
 * ============================================
 * Fournit des règles de validation réutilisables
 * et un middleware factory qui formate les erreurs
 * selon le format universel de l'API.
 */

const { body, param, query, validationResult } = require('express-validator');
const { ValidationError } = require('./errors');
const constants = require('./constants');

/**
 * Factory de middleware qui exécute les règles de validation
 * et renvoie une erreur formatée au format universel si échec.
 * 
 * @param {Array} rules - Tableau de règles express-validator
 * @returns {Function} Middleware Express (req, res, next)
 */
function validate(rules) {
    return async (req, res, next) => {
        // Exécuter toutes les règles de validation
        await Promise.all(rules.map(rule => rule.run(req)));
        
        const errors = validationResult(req);
        if (errors.isEmpty()) {
            return next();
        }

        const details = errors.array().map(err => ({
            field: err.path,
            message: err.msg,
            value: err.value,
        }));

        next(new ValidationError(details));
    };
}

/**
 * Validation d'un ID opaque (u-xxx, team-xxx, chal-xxx, etc.)
 */
const opaqueId = (field) =>
    body(field)
        .trim()
        .notEmpty().withMessage(`${field} est requis`)
        .matches(/^[a-z]+-[a-zA-Z0-9_-]+$/).withMessage(`${field} doit être un ID opaque valide`);

/**
 * Validation d'un username
 */
const username = (field = 'username') =>
    body(field)
        .trim()
        .notEmpty().withMessage('Le nom d\'utilisateur est requis')
        .isLength({ min: 3, max: 30 }).withMessage('Le nom d\'utilisateur doit faire entre 3 et 30 caractères')
        .matches(/^[a-zA-Z0-9_.-]+$/).withMessage('Le nom d\'utilisateur ne peut contenir que des lettres, chiffres, . _ -');

/**
 * Validation d'un email
 */
const email = (field = 'email') =>
    body(field)
        .trim()
        .notEmpty().withMessage('L\'email est requis')
        .isEmail().withMessage('Email invalide')
        .normalizeEmail();

/**
 * Validation d'un mot de passe selon la politique
 */
const password = (field = 'password') => {
    const policy = constants.PASSWORD_POLICY;
    const validators = [
        body(field)
            .notEmpty().withMessage('Le mot de passe est requis')
            .isLength({ min: policy.minLength }).withMessage(`Le mot de passe doit faire au moins ${policy.minLength} caractères`),
    ];

    if (policy.requireUppercase) {
        validators.push(body(field).matches(/[A-Z]/).withMessage('Le mot de passe doit contenir au moins une majuscule'));
    }
    if (policy.requireLowercase) {
        validators.push(body(field).matches(/[a-z]/).withMessage('Le mot de passe doit contenir au moins une minuscule'));
    }
    if (policy.requireDigit) {
        validators.push(body(field).matches(/[0-9]/).withMessage('Le mot de passe doit contenir au moins un chiffre'));
    }
    if (policy.requireSpecial) {
        validators.push(body(field).matches(/[!@#$%^&*(),.?":{}|<>]/).withMessage('Le mot de passe doit contenir au moins un caractère spécial'));
    }

    return validators;
};

/**
 * Validation d'un ID de paramètre d'URL
 */
const paramId = (field) =>
    param(field)
        .trim()
        .notEmpty().withMessage(`${field} est requis`);

/**
 * Validation d'un query parameter
 */
const queryParam = (field, options = {}) =>
    query(field)
        .optional()
        .trim()
        .isLength(options.length || { min: 1, max: 100 });

/**
 * Validation d'un boolean
 */
const boolean = (field) =>
    body(field)
        .optional()
        .isBoolean().withMessage(`${field} doit être un booléen`)
        .toBoolean();

/**
 * Validation d'un entier
 */
const integer = (field, options = {}) =>
    body(field)
        .optional()
        .isInt(options).withMessage(`${field} doit être un entier`)
        .toInt();

module.exports = {
    validate,
    opaqueId,
    username,
    email,
    password,
    paramId,
    queryParam,
    boolean,
    integer,
};